import Ionicons from "@expo/vector-icons/Ionicons";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { ReleaseNotesModal } from "../../src/ui/components/ReleaseNotesModal";
import { Segmented } from "../../src/ui/components/Segmented";
import {
  AccentPicker,
  Section,
  THEME_OPTIONS,
  ToggleRow,
  TV_REGION_OPTIONS,
  useReminderToggle,
} from "../../src/ui/components/SettingsRows";
import { timeLabel, type TimeFormat } from "../../src/ui/common/format";
import { dateToMinutes, minutesToDate } from "../../src/ui/notifications/quiet-hours";
import { installStatusText, isBusy } from "../../src/ui/updates/install-update";
import { RELEASES_URL, REPO_URL, reportProblemUrl } from "../../src/ui/common/links";
import { liveTrackingAvailable } from "../../src/ui/notifications/live-tracker-native";
import { REMINDER_LEADS, type ReminderLead } from "../../src/ui/settings/settings";
import { useSettings } from "../../src/ui/settings/settings-context";
import type { SpoilerScope } from "../../src/ui/spoilers/spoilers";
import { useSportsData } from "../../src/ui/data/sports-data-context";
import { shownLeagues } from "../../src/ui/leagues/followed";
import type { UpdateStatus } from "../../src/ui/updates/updates";
import { useColors, DIVIDER } from "../../src/ui/theme/theme";
import { favoritePlayersLabel, type FavoritePlayer } from "../../src/ui/player/favorite-players";
import { favoritesLabel } from "../../src/ui/team/favorites";
import { APP_VERSION, useUpdate } from "../../src/ui/updates/update-context";

const TIME_FORMAT_OPTIONS: { value: TimeFormat; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "12h", label: "12-hour" },
  { value: "24h", label: "24-hour" },
];

const SPOILER_SCOPE_OPTIONS: { value: SpoilerScope; label: string }[] = [
  { value: "all", label: "All games" },
  { value: "favorites", label: "Favourites" },
];

const LEAD_OPTIONS = REMINDER_LEADS.map((n) => ({ value: String(n), label: `${n} min` }));

/** The Favourites row: "TOR, MTL" (by league with more than one league), then players' surnames, or "None yet". */
function favoritesSummary(favorites: readonly string[], players: readonly FavoritePlayer[]): string {
  const parts = [
    favorites.length > 0 ? favoritesLabel(favorites) : "",
    players.length > 0 ? favoritePlayersLabel(players) : "",
  ];
  return parts.filter(Boolean).join(" · ") || "None yet";
}

export default function SettingsScreen() {
  const colors = useColors();
  const router = useRouter();
  const { settings, update } = useSettings();
  const sports = useSportsData();
  const { status, checking, checkNow, install, installNow, cancelInstall, openInBrowser, canInstallInApp } =
    useUpdate();
  const { setReminders, setLiveScores, permissionDenied } = useReminderToggle();
  const [notesOpen, setNotesOpen] = useState(false);

  const hasFavorites = settings.favoriteTeams.length > 0 || settings.favoritePlayers.length > 0;
  const playersNote = settings.favoritePlayers.length > 0 ? " and your players' tee times" : "";
  // Live scores also need the notification permission; the service only exists in the installed Android app.
  const liveAvailable = liveTrackingAvailable();

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content}>
      <Section
        title={
          sports.leagues().some((l) => sports.supports(l, "tournaments")) ? "Your teams and players" : "Your teams"
        }
      >
        {sports.leagues().length > 1 && (
          <NavRow
            label="Leagues"
            value={shownLeagues(sports.leagues(), settings)
              .map((l) => l.toUpperCase())
              .join(", ")}
            detail="Which leagues the tabs show, and their order."
            onPress={() => router.push("/leagues")}
          />
        )}
        <NavRow
          label="Favourites"
          value={favoritesSummary(settings.favoriteTeams, settings.favoritePlayers)}
          detail="Shown first on Scores. Reminders and live scores follow them."
          onPress={() => router.push("/favorites")}
          last
        />
      </Section>

      <Section title="Notifications">
        <ToggleRow
          label="Game start reminders"
          detail={
            permissionDenied
              ? "Notifications are blocked. Allow them for Hat Trick in your phone's settings, then try again."
              : !hasFavorites
                ? "Before your favourite teams' games. Pick a team first."
                : `Before your favourite teams' games${playersNote}.`
          }
          value={settings.remindersEnabled}
          onChange={setReminders}
        />
        {settings.remindersEnabled && (
          <View style={[styles.row, styles.subRow, styles.divider, { borderBottomColor: colors.border }]}>
            <Text style={[styles.label, { color: colors.text }]}>Remind me</Text>
            <View style={styles.picker}>
              <Segmented
                options={LEAD_OPTIONS}
                value={String(settings.reminderLeadMinutes)}
                onChange={(v) => update({ reminderLeadMinutes: Number(v) as ReminderLead })}
              />
            </View>
          </View>
        )}
        <ToggleRow
          label="Live scores"
          detail={
            !liveAvailable
              ? "Available in the installed Android app (not in Expo Go)."
              : !hasFavorites
                ? "Your favourite teams' games in a notification, even with the app closed. Pick a team first."
                : settings.favoritePlayers.length > 0
                  ? "Your favourite teams' games and players' rounds in a notification, even with the app closed."
                  : "Your favourite teams' games in a notification, even with the app closed."
          }
          value={liveAvailable && settings.liveScores}
          onChange={setLiveScores}
          disabled={!liveAvailable}
        />
        {liveAvailable && settings.liveScores && (
          <View style={styles.subSetting}>
            <ToggleRow
              label="Scoring alerts"
              detail={
                settings.spoilerShield
                  ? "Off while the spoiler shield is on."
                  : "Goals, late lead changes and the final score."
              }
              value={settings.goalAlerts}
              onChange={(goalAlerts) => update({ goalAlerts })}
            />
          </View>
        )}
        <ToggleRow
          label="Quiet hours"
          detail={`No reminders or scoring alerts from ${quietLabel(settings.quietStart)} to ${quietLabel(settings.quietEnd)}.`}
          value={settings.quietHours}
          onChange={(quietHours) => update({ quietHours })}
          last={!settings.quietHours}
        />
        {settings.quietHours && (
          <View style={[styles.row, styles.subRow]}>
            <TimeButton label="From" minutes={settings.quietStart} onPick={(quietStart) => update({ quietStart })} />
            <TimeButton label="To" minutes={settings.quietEnd} onPick={(quietEnd) => update({ quietEnd })} />
          </View>
        )}
      </Section>

      <Section title="Appearance">
        <View style={[styles.divider, { borderBottomColor: colors.border }]}>
          <Segmented options={THEME_OPTIONS} value={settings.theme} onChange={(theme) => update({ theme })} />
        </View>
        <ToggleRow
          label="Pure black (OLED)"
          detail="A black background whenever the app is dark."
          value={settings.pureBlack}
          onChange={(pureBlack) => update({ pureBlack })}
        />
        <AccentPicker value={settings.accent} onChange={(accent) => update({ accent })} />
        <ToggleRow
          label="Show logos and photos"
          detail="Off shows abbreviations and initials instead."
          value={settings.showLogos}
          onChange={(showLogos) => update({ showLogos })}
        />
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={[styles.label, { color: colors.text }]}>Time</Text>
            <Text style={[styles.detail, { color: colors.muted }]}>Auto follows your phone.</Text>
          </View>
          <View style={styles.picker}>
            <Segmented
              options={TIME_FORMAT_OPTIONS}
              value={settings.timeFormat}
              onChange={(timeFormat) => update({ timeFormat })}
            />
          </View>
        </View>
      </Section>

      <Section title="Watching">
        <ToggleRow
          label="Spoiler shield"
          detail={
            settings.spoilerShield && settings.spoilerScope === "favorites" && !hasFavorites
              ? "Hides nothing until you pick a favourite team."
              : "Hides scores until you tap Show, for games you watch on delay."
          }
          value={settings.spoilerShield}
          onChange={(spoilerShield) => update({ spoilerShield })}
        />
        {settings.spoilerShield && (
          <View style={[styles.row, styles.subRow, styles.divider, { borderBottomColor: colors.border }]}>
            <Text style={[styles.label, { color: colors.text }]}>For</Text>
            <View style={styles.picker}>
              <Segmented
                options={SPOILER_SCOPE_OPTIONS}
                value={settings.spoilerScope}
                onChange={(spoilerScope) => update({ spoilerScope })}
              />
            </View>
          </View>
        )}
        <View style={[styles.row, styles.divider, { borderBottomColor: colors.border }]}>
          <View style={styles.rowText}>
            <Text style={[styles.label, { color: colors.text }]}>TV channels for</Text>
            <Text style={[styles.detail, { color: colors.muted }]}>Auto uses your phone's region.</Text>
          </View>
          <View style={styles.picker}>
            <Segmented
              options={TV_REGION_OPTIONS}
              value={settings.tvRegion}
              onChange={(tvRegion) => update({ tvRegion })}
            />
          </View>
        </View>
        <ToggleRow
          label="Haptic feedback"
          detail="A light tap on pull to refresh and day swipes."
          value={settings.haptics}
          onChange={(haptics) => update({ haptics })}
          last
        />
      </Section>

      <Section title="About">
        <View style={[styles.row, styles.divider, { borderBottomColor: colors.border }]}>
          <View style={styles.rowText}>
            <Text style={[styles.label, { color: colors.text }]}>Hat Trick {APP_VERSION}</Text>
            <View style={styles.statusLine}>
              <Text style={[styles.detail, styles.statusText, { color: colors.muted }]}>
                {installStatusText(install) ?? updateDetail(status, checking)}
              </Text>
              {/* A separate button beside the status, so "What's new" and "Update" stay two focusable controls. */}
              {status.kind === "available" ? (
                <Pressable
                  onPress={() => setNotesOpen(true)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`What's new in version ${status.release.version}`}
                >
                  <Text style={[styles.detail, styles.linkText, { color: colors.accent }]}>What's new</Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => Linking.openURL(RELEASES_URL).catch(() => {})}
                  hitSlop={8}
                  accessibilityRole="link"
                  accessibilityLabel="Release notes"
                >
                  <Text style={[styles.detail, styles.linkText, { color: colors.accent }]}>Release notes</Text>
                </Pressable>
              )}
            </View>
          </View>
          {status.kind === "available" && install.kind === "downloading" ? (
            <Pressable
              onPress={cancelInstall}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Cancel the download"
            >
              <Text style={[styles.label, styles.linkText, { color: colors.accent }]}>Cancel</Text>
            </Pressable>
          ) : status.kind === "available" ? (
            <Pressable
              onPress={install.kind === "failed" ? openInBrowser : installNow}
              disabled={isBusy(install)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`${canInstallInApp ? "Update to" : "Download"} version ${status.release.version}`}
            >
              <Text style={[styles.label, styles.linkText, { color: isBusy(install) ? colors.muted : colors.accent }]}>
                {install.kind === "failed" ? "Open in browser" : canInstallInApp ? "Update" : "Download"}
              </Text>
            </Pressable>
          ) : (
            <Pressable onPress={checkNow} disabled={checking} hitSlop={8} accessibilityRole="button">
              <Text style={[styles.label, styles.linkText, { color: checking ? colors.muted : colors.accent }]}>
                Check now
              </Text>
            </Pressable>
          )}
        </View>
        <ToggleRow
          label="Check for updates automatically"
          detail="Once a day at most. Nothing downloads until you tap Update."
          value={settings.checkForUpdates}
          onChange={(checkForUpdates) => update({ checkForUpdates })}
        />
        <ReleaseNotesModal visible={notesOpen} onClose={() => setNotesOpen(false)} />
        <NavRow
          label="Run setup again"
          detail="Leagues, favourite teams, theme and reminders."
          onPress={() => router.push({ pathname: "/welcome", params: { again: "1" } })}
        />
        <NavRow
          label="Diagnostics"
          detail="Problems loading data. Stays on your phone unless you share it."
          onPress={() => router.push("/diagnostics")}
        />
        <LinkRow
          label="Report a problem"
          detail="Opens a GitHub issue. To attach the diagnostics log, report from Diagnostics."
          url={reportProblemUrl({ version: APP_VERSION, platform: Platform.OS, osVersion: Platform.Version })}
        />
        <LinkRow label="GitHub repository" detail="peakears/hat-trick" url={REPO_URL} last />
      </Section>

      <Text style={[styles.footer, { color: colors.muted }]}>
        Not affiliated with the NHL, the NBA, the NFL, ESPN or any team.
      </Text>
    </ScrollView>
  );
}

/** What the About section says under the version. */
function updateDetail(status: UpdateStatus, checking: boolean): string {
  if (checking) return "Checking for updates...";
  switch (status.kind) {
    case "available":
      return `Version ${status.release.version} is available.`;
    case "up-to-date":
      return `Up to date. Checked at ${timeLabel(new Date(status.checkedAt).toISOString())}.`;
    case "error":
      return `${status.message}.`;
    case "unknown":
      return "Not checked yet.";
  }
}

/** A row that opens another page: a label, an optional value beside it and a line under it, then a chevron. */
function NavRow({
  label,
  value,
  detail,
  onPress,
  last = false,
}: {
  label: string;
  value?: string;
  detail?: string;
  onPress: () => void;
  last?: boolean;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}: ${value}` : label}
      style={[styles.row, !last && styles.divider, !last && { borderBottomColor: colors.border }]}
    >
      <View style={styles.rowText}>
        <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
        {detail ? <Text style={[styles.detail, { color: colors.muted }]}>{detail}</Text> : null}
      </View>
      {value ? (
        <Text numberOfLines={1} style={[styles.value, { color: colors.muted }]}>
          {value}
        </Text>
      ) : null}
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
  );
}

/** A time of day (minutes after midnight) as the app writes times: "11:00 p.m.". */
function quietLabel(minutes: number): string {
  return timeLabel(minutesToDate(minutes).toISOString());
}

/** "From 11:00 p.m.": opens Android's time dialog. */
function TimeButton({ label, minutes, onPick }: { label: string; minutes: number; onPick: (minutes: number) => void }) {
  const colors = useColors();
  const open = () =>
    DateTimePickerAndroid.open({
      value: minutesToDate(minutes),
      mode: "time",
      onChange: (event, value) => {
        if (event.type === "set" && value) onPick(dateToMinutes(value));
      },
    });
  return (
    <Pressable
      onPress={open}
      disabled={Platform.OS !== "android"}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${quietLabel(minutes)}, change`}
      style={styles.timeButton}
    >
      <Text style={[styles.detail, { color: colors.muted }]}>{label}</Text>
      <Text style={[styles.label, styles.linkText, { color: colors.accent }]}>{quietLabel(minutes)}</Text>
    </Pressable>
  );
}

/** A row that opens a web page in the browser. */
function LinkRow({
  label,
  detail,
  url,
  last = false,
}: {
  label: string;
  detail?: string;
  url: string;
  last?: boolean;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={() => Linking.openURL(url).catch(() => {})}
      accessibilityRole="link"
      style={[styles.row, !last && styles.divider, !last && { borderBottomColor: colors.border }]}
    >
      <View style={styles.rowText}>
        <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
        {detail ? <Text style={[styles.detail, { color: colors.muted }]}>{detail}</Text> : null}
      </View>
      <Ionicons name="open-outline" size={16} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 20 },
  row: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 12, gap: 12 },
  rowText: { flex: 1, gap: 2 },
  label: { fontSize: 16 },
  detail: { fontSize: 13 },
  picker: { flex: 1 },
  // A setting that belongs to the switch above it, indented under it.
  subRow: { paddingLeft: 30 },
  subSetting: { paddingLeft: 16 },
  timeButton: { flex: 1, gap: 2 },
  value: { fontSize: 15, maxWidth: "40%" },
  divider: { borderBottomWidth: DIVIDER },
  linkText: { fontWeight: "600" },
  statusText: { flexShrink: 1 },
  statusLine: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 8 },
  footer: { textAlign: "center", fontSize: 12, lineHeight: 18 },
});
