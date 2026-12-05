// The home screen widget's layout. Only widget-native.ts loads this file: importing the widget library reaches its
// native module, which Expo Go and iOS do not have.
import { FlexWidget, TextWidget, type HexColor } from "react-native-android-widget";
import type { Settings } from "../settings/settings";
import { colorsFor, schemeFor, type Colors } from "../theme/palette";
import { widgetLink, type WidgetSide, type WidgetView } from "./widget-view";

const hex = (c: string) => c as HexColor;

function Side({ side, colors, align }: { side: WidgetSide; colors: Colors; align: "left" | "right" }) {
  const color = hex(side.lost ? colors.muted : colors.text);
  const abbrev = <TextWidget text={side.abbrev} style={{ fontSize: 15, fontWeight: "700", color }} />;
  const score =
    side.score === undefined ? null : (
      <TextWidget
        text={side.score}
        style={{
          fontSize: 24,
          fontWeight: "700",
          color,
          marginLeft: align === "left" ? 8 : 0,
          marginRight: align === "right" ? 8 : 0,
        }}
      />
    );
  return (
    <FlexWidget
      style={{
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: align === "left" ? "flex-start" : "flex-end",
      }}
    >
      {align === "left" ? abbrev : score}
      {align === "left" ? score : abbrev}
    </FlexWidget>
  );
}

/** The widget in one scheme's colours: away, the status between, home; or a two-line message. */
function TeamScore({ view, colors }: { view: WidgetView; colors: Colors }) {
  const link = widgetLink(view);
  const click = link
    ? ({ clickAction: "OPEN_URI", clickActionData: { uri: link } } as const)
    : ({ clickAction: "OPEN_APP" } as const);
  const root = {
    height: "match_parent",
    width: "match_parent",
    backgroundColor: hex(colors.card),
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 8,
  } as const;

  if (view.kind === "message") {
    return (
      <FlexWidget
        {...click}
        accessibilityLabel={`${view.title}. ${view.detail}`}
        style={{ ...root, flexDirection: "column", alignItems: "center", justifyContent: "center" }}
      >
        <TextWidget text={view.title} style={{ fontSize: 14, fontWeight: "700", color: hex(colors.text) }} />
        <TextWidget text={view.detail} style={{ fontSize: 12, color: hex(colors.muted), marginTop: 2 }} />
      </FlexWidget>
    );
  }

  return (
    <FlexWidget
      {...click}
      accessibilityLabel={view.spoken}
      style={{ ...root, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
    >
      <Side side={view.away} colors={colors} align="left" />
      <FlexWidget style={{ flexDirection: "column", alignItems: "center", paddingHorizontal: 8 }}>
        <TextWidget
          text={view.live ? `● ${view.status}` : view.status}
          maxLines={1}
          style={{ fontSize: 12, fontWeight: "600", color: hex(view.live ? colors.live : colors.muted) }}
        />
      </FlexWidget>
      <Side side={view.home} colors={colors} align="right" />
    </FlexWidget>
  );
}

/** The widget in light and dark, following the phone's theme; dark is pure black when the app's setting says so. */
export function renderTeamScore(view: WidgetView, settings: Settings) {
  return {
    light: <TeamScore view={view} colors={colorsFor("light", settings.accent)} />,
    dark: <TeamScore view={view} colors={colorsFor(schemeFor(true, settings.pureBlack), settings.accent)} />,
  };
}
