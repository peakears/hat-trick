// A team's colour for small marks (the bar beside it on a Scores card, the band on its page), from the stored table in
// team-colors-data.ts. Pure: no React Native imports. Never a fill under text, and never the only way to tell teams
// apart: the logo and name are always there.
import { contrastRatio, luminance } from "./palette";
import { TEAM_COLORS } from "./team-colors-data";

/** The least contrast a mark needs against what it sits on (WCAG's 3:1 for graphics, as palette.test.ts uses). */
const MARK_CONTRAST = 3;

/** `color` mixed with white (or black) by `share`, 0-1. */
function mix(color: string, towardWhite: boolean, share: number): string {
  const target = towardWhite ? 255 : 0;
  const channel = (i: number) => {
    const value = parseInt(color.slice(1 + i * 2, 3 + i * 2), 16);
    return Math.round(value + (target - value) * share)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(0)}${channel(1)}${channel(2)}`;
}

/**
 * The team's colour that reads on `background`: its main colour, else its alternate (the Bruins' black on a dark card
 * is gold), else the main colour lightened (on a dark background; darkened on a light one) just enough to read, so a
 * navy team still gets a blue mark. Undefined for a team with no colours (the PWHL and golf's players, or a team
 * added since the table was made).
 */
export function teamAccent(league: string, teamId: string, background: string): string | undefined {
  const colors = TEAM_COLORS[`${league}:${teamId}`];
  if (!colors) return undefined;
  const direct = colors.find((color) => contrastRatio(color, background) >= MARK_CONTRAST);
  if (direct) return direct;
  const towardWhite = luminance(background) < 0.5;
  for (let share = 0.1; share <= 1; share += 0.1) {
    const shade = mix(colors[0], towardWhite, share);
    if (contrastRatio(shade, background) >= MARK_CONTRAST) return shade;
  }
  return undefined;
}
