// What a home screen widget shows, loaded through the app's one SportsData (cache first, so a refresh usually costs
// no request). Used by the widget's task, its team picker and the live score loop; the rules are in widget-view.ts.
import { getLocales } from "expo-localization";
import type { Settings } from "../settings/settings";
import { loadSettings } from "../settings/settings";
import { scoresToday } from "../common/format";
import { applyTimeFormat } from "../common/clock-native";
import { getServices } from "../data/sports-data-context";
import { resolveRegion } from "../game/broadcasts";
import { NO_REVEALS, isGameHidden } from "../spoilers/spoilers";
import { widgetTeam } from "./widget-store";
import { SETUP_VIEW, offlineView, widgetGame, widgetView, type WidgetTeam, type WidgetView } from "./widget-view";

/** A widget's view and the settings it was drawn with (its colours follow the accent and pure black). */
export interface LoadedWidget {
  view: WidgetView;
  settings: Settings;
}

/** What widget `widgetId` shows now. Never throws: a failure shows a message on the widget instead. */
export async function loadWidget(widgetId: number): Promise<LoadedWidget> {
  const { store } = getServices();
  const settings = await loadSettings(store);
  // The widget's task can run with no screen open, so its times follow the setting here too.
  applyTimeFormat(settings.timeFormat);
  const team = await widgetTeam(store, widgetId).catch(() => undefined);
  if (!team) return { view: SETUP_VIEW, settings };
  return { view: await teamView(team, settings), settings };
}

/** The view for `team`, for a widget or the picker's preview. */
export async function teamView(team: WidgetTeam, settings: Settings): Promise<WidgetView> {
  const { data } = getServices();
  if (!data.leagues().includes(team.league) || !data.supports(team.league, "team")) return offlineView(team);
  const now = new Date();
  try {
    const detail = (await data.getTeam(team.league, team.teamId)).data;
    let game = widgetGame(detail, now);
    // Today's game reads from the day's scores, which the Scores tab and the live score service keep fresh (every
    // 30 s while a favourite plays); the team's schedule can be a few minutes behind.
    if (game && scoresToday(new Date(game.startTime)) === scoresToday(now)) {
      const id = game.id;
      const day = await data.getScores(team.league, scoresToday(now)).catch(() => undefined);
      game = day?.data.find((g) => g.id === id) ?? game;
    }
    const only = settings.spoilerScope === "favorites" ? settings.favoriteTeams : undefined;
    // Reveals are in the app's memory only, so the widget always starts hidden while the shield is on.
    const hidden = game ? isGameHidden(game, settings.spoilerShield, NO_REVEALS, only) : false;
    // TV channels for the Settings choice, or the phone's region (no permission, no network).
    const region = resolveRegion(settings.tvRegion, getLocales()[0]?.regionCode);
    return widgetView(team, game, { now, hidden, region });
  } catch {
    return offlineView(team);
  }
}
