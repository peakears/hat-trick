import * as SplashScreen from "expo-splash-screen";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Appearance } from "react-native";
import type { LeagueId, Player } from "../../domain";
import { playerKey, toggleFavoritePlayer } from "../player/favorite-players";
import { AsyncStorageStore } from "../data/async-storage-store";
import { toggleFavorite } from "../team/favorites";
import { pruneAlerts } from "../notifications/team-alerts";
import { applyTimeFormat } from "../common/clock-native";
import { DEFAULT_SETTINGS, colorSchemeOverride, loadSettings, saveSettings, type Settings } from "./settings";

// Keep the splash screen up until the stored theme is applied, so a dark-theme user never sees a light flash.
SplashScreen.preventAutoHideAsync().catch(() => {});

const store = new AsyncStorageStore();

interface SettingsContextValue {
  settings: Settings;
  /** False until the stored settings are read. Until then `settings` holds defaults, so act on it only when true. */
  loaded: boolean;
  update: (patch: Partial<Settings>) => void;
  /** Stars the team, or un-stars it if it already is a favourite. */
  toggleFavoriteTeam: (league: LeagueId, teamId: string) => void;
  /** Stars the player (golf), or un-stars them. */
  toggleFavoritePlayer: (player: Player) => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  // Before the screens below draw, so every time they write follows the setting (and the phone's switch).
  applyTimeFormat(settings.timeFormat);

  useEffect(() => {
    let active = true;
    loadSettings(store)
      .then((stored) => {
        if (!active) return;
        Appearance.setColorScheme(colorSchemeOverride(stored.theme));
        setSettings(stored);
      })
      .finally(() => {
        if (active) setLoaded(true);
        SplashScreen.hideAsync().catch(() => {});
      });
    return () => {
      active = false;
    };
  }, []);

  const update = useCallback(
    (patch: Partial<Settings>) => {
      const next = { ...settings, ...patch };
      if (next.theme !== settings.theme) Appearance.setColorScheme(colorSchemeOverride(next.theme));
      setSettings(next);
      saveSettings(store, next).catch(() => {});
    },
    [settings],
  );

  const toggleFavoriteTeam = useCallback(
    (league: LeagueId, teamId: string) => {
      const favoriteTeams = toggleFavorite(settings.favoriteTeams, league, teamId);
      // A team removed from the favourites loses its alert switches, so starring it again turns them all back on.
      update({ favoriteTeams, teamAlerts: pruneAlerts(settings.teamAlerts, favoriteTeams) });
    },
    [settings.favoriteTeams, settings.teamAlerts, update],
  );

  const toggleFavoritePlayerFn = useCallback(
    (player: Player) => {
      const favoritePlayers = toggleFavoritePlayer(settings.favoritePlayers, player);
      // As for teams: a player removed loses their alert switches.
      update({
        favoritePlayers,
        playerAlerts: pruneAlerts(settings.playerAlerts, favoritePlayers.map(playerKey)),
      });
    },
    [settings.favoritePlayers, settings.playerAlerts, update],
  );

  const value = useMemo(
    () => ({ settings, loaded, update, toggleFavoriteTeam, toggleFavoritePlayer: toggleFavoritePlayerFn }),
    [settings, loaded, update, toggleFavoriteTeam, toggleFavoritePlayerFn],
  );
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const value = useContext(SettingsContext);
  if (!value) throw new Error("useSettings must be used inside SettingsProvider");
  return value;
}
