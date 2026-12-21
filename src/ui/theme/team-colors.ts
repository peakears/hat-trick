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

/** How colourful a colour is: the spread of its channels. Near-black and grey are low; navy and burgundy are high. */
function chroma(color: string): number {
  const channels = [0, 1, 2].map((i) => parseInt(color.slice(1 + i * 2, 3 + i * 2), 16));
  return Math.max(...channels) - Math.min(...channels);
}

/** A colour with at least this much chroma keeps its hue when lightened, so it can stand in for itself on a dark card. */
const KEEPS_HUE = 40;

/**
 * The colours of a team that read on `background`, best first. The main colour comes first: as it is when it reads, or
 * lightened (on a dark background; darkened on a light one) just enough to read when it has a hue to keep, so the
 * Maple Leafs' navy is a lighter blue and not white. A near-black main colour is no use lightened (it turns grey), so
 * the alternate comes first (the Bruins' black on a dark card is gold). Then the rest, each lightened as needed. Empty
 * for a team with no colours (golf's players, or a team added since the table was made).
 */
function accentOptions(league: string, teamId: string, background: string): string[] {
  const colors = TEAM_COLORS[`${league}:${teamId}`];
  if (!colors) return [];
  const towardWhite = luminance(background) < 0.5;
  const reads = (color: string) => contrastRatio(color, background) >= MARK_CONTRAST;
  const readable = (color: string) => {
    if (reads(color)) return color;
    for (let share = 0.1; share <= 1; share += 0.1) {
      const shade = mix(color, towardWhite, share);
      if (reads(shade)) return shade;
    }
    return undefined;
  };
  const [main] = colors;
  const first = reads(main) || chroma(main) >= KEEPS_HUE ? readable(main) : undefined;
  const direct = colors.filter(reads);
  const shaded = colors.map(readable).filter((color): color is string => color !== undefined);
  return [...new Set([...(first ? [first] : []), ...direct, ...shaded])];
}

/** The team's colour that reads on `background`. Undefined for a team with no colours. */
export function teamAccent(league: string, teamId: string, background: string): string | undefined {
  return accentOptions(league, teamId, background)[0];
}

/** How far apart two colours must be (distance in RGB, of 441 at most) to tell the teams apart at a glance. */
const DISTINCT = 110;

export function distance(a: string, b: string): number {
  const channel = (color: string, i: number) => parseInt(color.slice(1 + i * 2, 3 + i * 2), 16);
  return Math.hypot(channel(a, 0) - channel(b, 0), channel(a, 1) - channel(b, 1), channel(a, 2) - channel(b, 2));
}

/**
 * The colours for the two teams of one game, by team id (`teams` is away, then home). Teams that share a colour (two
 * orange teams) would be impossible to tell apart, so the home team keeps its first choice and the away team moves to
 * its next colour that differs; only when none does, the home team moves too. When no pair differs, each keeps its
 * first choice.
 */
export function matchupAccents(
  teams: { league: string; id: string }[],
  background: string,
): Record<string, string | undefined> {
  const options = teams.map((team) => accentOptions(team.league, team.id, background));
  let chosen = options.map((list) => list[0]);
  if (teams.length === 2 && options[0].length > 0 && options[1].length > 0) {
    outer: for (const home of options[1]) {
      for (const away of options[0]) {
        if (distance(away, home) >= DISTINCT) {
          chosen = [away, home];
          break outer;
        }
      }
    }
  }
  return Object.fromEntries(teams.map((team, i) => [team.id, chosen[i]]));
}
