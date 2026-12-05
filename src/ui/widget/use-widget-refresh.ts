import { useEffect } from "react";
import { AppState } from "react-native";
import { useSettings } from "../settings/settings-context";
import { refreshWidgets } from "./widget-native";

/**
 * Redraws the home screen widgets from the cache when the app goes to the background (so they show what was just
 * loaded) and when a setting they follow changes (the shield, colours, the clock). A no-op without the widget's
 * native module (Expo Go, iOS).
 */
export function useWidgetRefresh(): void {
  const { settings, loaded } = useSettings();
  const { spoilerShield, spoilerScope, favoriteTeams, accent, pureBlack, timeFormat } = settings;

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") refreshWidgets().catch(() => {});
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (loaded) refreshWidgets().catch(() => {});
  }, [loaded, spoilerShield, spoilerScope, favoriteTeams, accent, pureBlack, timeFormat]);
}
