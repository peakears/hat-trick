// The only code that loads react-native-android-widget (with TeamScoreWidget.tsx, which only this file loads): the
// home screen widget's task, its team picker and refreshes. The library looks its native module up as soon as it is
// imported, which throws where there is none (Expo Go, iOS), so it is only required on Android outside Expo Go, and
// every call here is a no-op elsewhere.
import Constants, { ExecutionEnvironment } from "expo-constants";
import { Platform } from "react-native";
import type { WidgetInfo, WidgetTaskHandlerProps } from "react-native-android-widget";
import { getServices } from "../data/sports-data-context";
import { loadWidget } from "./widget-data";
import { removeWidgetTeam } from "./widget-store";

type Lib = typeof import("react-native-android-widget");
type Layout = typeof import("./TeamScoreWidget");

/** The widget's name in app.json's plugin config. */
const WIDGET = "TeamScore";

let lib: Lib | null | undefined;
let layout: Layout | undefined;

function library(): Lib | null {
  if (lib !== undefined) return lib;
  lib = null;
  if (Platform.OS !== "android" || Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return lib;
  try {
    lib = require("react-native-android-widget") as Lib;
    layout = require("./TeamScoreWidget") as Layout;
  } catch {
    lib = null;
  }
  return lib;
}

/** What a widget should draw now, in light and dark, laid out for its size. */
async function drawing(info: Pick<WidgetInfo, "widgetId" | "width" | "height">) {
  const { view, settings } = await loadWidget(info.widgetId);
  return layout!.renderTeamScore(view, settings, { width: info.width, height: info.height });
}

async function onWidgetTask({ widgetInfo, widgetAction, renderWidget }: WidgetTaskHandlerProps): Promise<void> {
  if (widgetAction === "WIDGET_DELETED") {
    await removeWidgetTeam(getServices().store, widgetInfo.widgetId).catch(() => {});
    return;
  }
  // Taps open a link (no click actions come here); added, update and resized all redraw.
  if (widgetAction === "WIDGET_CLICK") return;
  renderWidget(await drawing(widgetInfo));
}

/**
 * Registers the widget's task and its team picker at startup (index.ts), before any screen: Android starts the JS
 * for either with no screen open. Both stay in JS (AppRegistry) until a widget runs.
 */
export function registerWidgets(): void {
  const k = library();
  if (!k) return;
  k.registerWidgetTaskHandler(onWidgetTask);
  // Loaded here, not at the top: the picker pulls in screens' code the widget task never needs.
  const { WidgetConfigScreen } = require("./WidgetConfigScreen") as typeof import("./WidgetConfigScreen");
  k.registerWidgetConfigurationScreen(WidgetConfigScreen);
}

/** Redraws every widget on the home screen from the cache (the live score loop, the app going to the background). */
export async function refreshWidgets(): Promise<void> {
  const k = library();
  if (!k) return;
  await k.requestWidgetUpdate({ widgetName: WIDGET, renderWidget: (info) => drawing(info) }).catch(() => {});
}

/** The picker draws the widget it set up (the library hands it a `renderWidget` for that widget). */
export async function drawWidget(
  info: WidgetInfo,
  render: (widget: ReturnType<Layout["renderTeamScore"]>) => void,
): Promise<void> {
  if (!library()) return;
  render(await drawing(info));
}
