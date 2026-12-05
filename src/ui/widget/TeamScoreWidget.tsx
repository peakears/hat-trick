// The home screen widget's layout. Only widget-native.ts loads this file: importing the widget library reaches its
// native module, which Expo Go and iOS do not have.
import { FlexWidget, TextWidget, type HexColor } from "react-native-android-widget";
import type { Settings } from "../settings/settings";
import { FONT_FAMILIES } from "../theme/fonts";
import { colorsFor, schemeFor, type Colors } from "../theme/palette";
import { widgetLink, type WidgetSide, type WidgetView } from "./widget-view";

const hex = (c: string) => c as HexColor;

/** The scoreboard font the app uses for scores (bundled by the plugin's `fonts`, matched by file name). */
const SCORE_FONT = FONT_FAMILIES.scoreBold;

interface Look {
  colors: Colors;
}

/** A team: its abbreviation (in the accent colour for the widget's own team) and its score, or its record before. */
function Side({ side, look, align }: { side: WidgetSide; look: Look; align: "left" | "right" }) {
  const { colors } = look;
  const dim = side.lost ? colors.muted : colors.text;
  const abbrevColor = hex(side.own && !side.lost ? colors.accent : dim);
  const abbrev = <TextWidget text={side.abbrev} style={{ fontSize: 15, fontWeight: "800", color: abbrevColor }} />;
  const edge = align === "left" ? "flex-start" : "flex-end";

  if (side.score === undefined) {
    // Before the game: the abbreviation over the record.
    return (
      <FlexWidget style={{ flex: 1, flexDirection: "column", alignItems: edge }}>
        {abbrev}
        {side.record !== undefined && (
          <TextWidget text={side.record} style={{ fontSize: 11, color: hex(colors.muted), marginTop: 1 }} />
        )}
      </FlexWidget>
    );
  }

  const score = (
    <TextWidget
      text={side.score}
      style={{
        fontSize: 30,
        fontFamily: SCORE_FONT,
        color: hex(dim),
        marginLeft: align === "left" ? 10 : 0,
        marginRight: align === "right" ? 10 : 0,
      }}
    />
  );
  return (
    <FlexWidget style={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: edge }}>
      {align === "left" ? abbrev : score}
      {align === "left" ? score : abbrev}
    </FlexWidget>
  );
}

/** The status (red with a dot while live) over the detail line: shots, down and distance, a top performer, TV. */
function Middle({ view, look }: { view: Extract<WidgetView, { kind: "game" }>; look: Look }) {
  const { colors } = look;
  return (
    <FlexWidget
      style={{
        height: "match_parent",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 6,
      }}
    >
      <TextWidget
        text={view.live ? `● ${view.status}` : view.status.toUpperCase()}
        maxLines={1}
        style={{
          fontSize: 12,
          fontWeight: "800",
          letterSpacing: view.live ? 0 : 0.04,
          color: hex(view.live ? colors.live : colors.text),
        }}
      />
      {view.detail !== undefined && (
        <TextWidget
          text={view.detail}
          maxLines={1}
          truncate="END"
          style={{ fontSize: 11, fontWeight: "600", color: hex(colors.muted), marginTop: 2 }}
        />
      )}
    </FlexWidget>
  );
}

/**
 * The widget in one scheme's colours: the game, or a message. Every level fills the widget's height (a widget's
 * views only wrap their content unless told otherwise), so the status sits centred between the two teams.
 */
function TeamScore({ view, look }: { view: WidgetView; look: Look }) {
  const { colors } = look;
  const link = widgetLink(view);
  const click = link
    ? ({ clickAction: "OPEN_URI", clickActionData: { uri: link } } as const)
    : ({ clickAction: "OPEN_APP" } as const);

  return (
    <FlexWidget
      {...click}
      accessibilityLabel={view.kind === "game" ? view.spoken : `${view.title}. ${view.detail}`}
      style={{
        height: "match_parent",
        width: "match_parent",
        flexDirection: "column",
        justifyContent: "center",
        backgroundColor: hex(colors.card),
        borderRadius: 22,
        paddingHorizontal: 16,
        paddingVertical: 4,
      }}
    >
      {view.kind === "message" && (
        <TextWidget text={view.title} style={{ fontSize: 15, fontWeight: "800", color: hex(colors.text) }} />
      )}
      {view.kind === "message" && (
        <TextWidget text={view.detail} style={{ fontSize: 12, color: hex(colors.muted), marginTop: 2 }} />
      )}
      {view.kind === "game" && (
        <FlexWidget style={{ flex: 1, width: "match_parent", flexDirection: "row", alignItems: "center" }}>
          <Side side={view.away} look={look} align="left" />
          <Middle view={view} look={look} />
          <Side side={view.home} look={look} align="right" />
        </FlexWidget>
      )}
    </FlexWidget>
  );
}

/** The widget in light and dark, following the phone's theme; dark is pure black when the app's setting says so. */
export function renderTeamScore(view: WidgetView, settings: Settings) {
  return {
    light: <TeamScore view={view} look={{ colors: colorsFor("light", settings.accent) }} />,
    dark: <TeamScore view={view} look={{ colors: colorsFor(schemeFor(true, settings.pureBlack), settings.accent) }} />,
  };
}
