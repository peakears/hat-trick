import type { z } from "zod";
import type { AdapterWarning, RequestOptions } from "../../domain";
import { parseWith } from "../validate";
import { EspnClient, type EspnClientOptions } from "./client";
import { EspnResponseError } from "./errors";

export interface EspnSourceOptions extends EspnClientOptions {
  /** Called for each minor field the API returned in an unexpected shape. Defaults to console.warn. */
  onWarning?: (warning: AdapterWarning) => void;
}

/**
 * Requests for one ESPN league: fetch, then validate with the shared policy (../validate.ts: a core field that does
 * not match is an EspnResponseError, a minor one a warning), and best-effort extras. `label` is the league as error
 * messages and console warnings name it ("NBA").
 */
export class EspnSource {
  private readonly client: EspnClient;
  private readonly onWarning: (warning: AdapterWarning) => void;

  constructor(
    private readonly label: string,
    options: EspnSourceOptions = {},
  ) {
    this.client = new EspnClient(label, options);
    const tag = label.toLowerCase();
    this.onWarning = options.onWarning ?? ((w) => console.warn(`[${tag}] ${w.message} (${w.url})`));
  }

  /** The response at `url`, validated against `schema`. */
  async get<T extends z.ZodType>(url: string, schema: T, options: RequestOptions = {}): Promise<z.output<T>> {
    const data = await this.client.get(url);
    return parseWith(
      schema,
      data,
      url,
      options.onWarning ?? this.onWarning,
      (details, issues) =>
        new EspnResponseError(`${this.label} API response did not match the expected shape:\n${details}`, url, issues),
    );
  }

  /** A best-effort request: undefined, with a warning, if it fails. */
  async extra<T extends z.ZodType>(
    url: string,
    schema: T,
    what: string,
    options?: RequestOptions,
  ): Promise<z.output<T> | undefined> {
    try {
      return await this.get(url, schema, options);
    } catch (err) {
      this.extraFailed(url, what, err, options);
      return undefined;
    }
  }

  /** A best-effort extra failed: the page shows without it, and the failure is passed on as a warning. */
  extraFailed(url: string, what: string, err: unknown, options?: RequestOptions): void {
    const reason = err instanceof Error ? err.message : String(err);
    (options?.onWarning ?? this.onWarning)({ url, message: `${what} left out: ${reason}` });
  }
}
