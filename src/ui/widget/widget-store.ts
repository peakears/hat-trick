// Which team each home screen widget follows, by Android's widget id, under its own key (not `cache:`, so pruning
// and CACHE_VERSION bumps never clear it). Pure apart from the store passed in; tested in widget-store.test.ts.
import { z } from "zod";
import type { KeyValueStore } from "../../data/store";
import type { WidgetTeam } from "./widget-view";

const KEY = "widgets:v1";

const TeamSchema = z.object({ league: z.string(), teamId: z.string() });
// One bad entry is dropped, not every widget's team.
const StoredSchema = z.record(z.string(), z.unknown()).catch({});

async function readAll(store: KeyValueStore): Promise<Record<string, WidgetTeam>> {
  let raw: unknown;
  try {
    raw = JSON.parse((await store.get(KEY)) ?? "{}");
  } catch {
    raw = {};
  }
  const out: Record<string, WidgetTeam> = {};
  for (const [id, value] of Object.entries(StoredSchema.parse(raw))) {
    const team = TeamSchema.safeParse(value);
    if (team.success) out[id] = team.data as WidgetTeam;
  }
  return out;
}

/** The team widget `widgetId` follows, or undefined before one is picked. */
export async function widgetTeam(store: KeyValueStore, widgetId: number): Promise<WidgetTeam | undefined> {
  return (await readAll(store))[String(widgetId)];
}

export async function setWidgetTeam(store: KeyValueStore, widgetId: number, team: WidgetTeam): Promise<void> {
  const all = await readAll(store);
  all[String(widgetId)] = { league: team.league, teamId: team.teamId };
  await store.set(KEY, JSON.stringify(all));
}

/** Forgets a widget removed from the home screen. */
export async function removeWidgetTeam(store: KeyValueStore, widgetId: number): Promise<void> {
  const all = await readAll(store);
  if (!(String(widgetId) in all)) return;
  delete all[String(widgetId)];
  await store.set(KEY, JSON.stringify(all));
}
