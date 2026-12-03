import type { z } from "zod";

/** A request to ESPN's API failed: offline, timed out, an error status or a body that is not JSON. */
export class EspnApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly url?: string,
  ) {
    super(message);
    this.name = "EspnApiError";
  }
}

/** The API answered, but a core field was missing or the wrong type (API drift). */
export class EspnResponseError extends EspnApiError {
  constructor(
    message: string,
    url: string,
    readonly issues: z.core.$ZodIssue[],
  ) {
    super(message, undefined, url);
    this.name = "EspnResponseError";
  }
}
