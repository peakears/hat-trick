# PWHL adapter

Facts about ESPN's PWHL data that the code depends on. Loaded only when working in this folder; the root CLAUDE.md has the rules (validation policy, fixtures first, CACHE_VERSION). The source, hosts and client are the NBA's (`src/adapters/nba/CLAUDE.md`), the shapes the NFL's scoreboard and standings with hockey's periods.

ESPN's site API: unofficial and undocumented, no key, and **reachable from Claude sessions**, so fixtures are recorded here with curl. The league is `hockey/pwhl` (`leagues[0].id` 24531); its image server `a.espncdn.com` (logos) is not reachable from a session unless the environment allows it, and nothing here needs it.

**ESPN has only part of the league** (checked 2026-12-16): scores, standings, teams and team schedules. The game summary's `boxscore.players` and `boxscore.teams`, `plays` and `scoringPlays` are empty or absent even for games played weeks ago (`playByPlayAvailable` false), `teams/<abbrev>/roster` has no `athletes`, `teams/<abbrev>/athletes/statistics` is a 404, `statistics/byathlete` has no athletes, `site/v3/.../leaders` is a 404. So the adapter has `getScores`, `getStandings` and `getTeam` (the team's games, no stat tables) and nothing else: no game page, plays, player page or leaders, and the app hides what leads there. The full data is on the league's own stats feed (HockeyTech, the platform the PWHL's site runs on; not checked from here, and it needs an access key the site ships in its own code): that would be a second source for game pages and players, in a subfolder as the NHL's ESPN one is (#212 tracks HockeyTech for the AHL and OHL, which ESPN lacks).

## Which endpoint has what

- `site.api.espn.com/apis/site/v2/sports/hockey/pwhl/scoreboard?dates=YYYYMMDD`: the day's games, **by US Eastern date** (a 7 pm ET game is on that day, though its UTC time is the next). Without `dates` it returns the current day only. `leagues[0].calendar` lists the season's game days (the scoreboard of a day with none has no events). Per event: `status` (the competition has the same one) with `period`, `displayClock` and `type` (`name`, `state` pre/in/post, `detail`); `competitions[0].competitors[]` (`homeAway`, `team` with `abbreviation` ("OTT", "NY", "SJ", "VGS"), `displayName`, `shortDisplayName` ("Charge") and a `logo`, `score` as a string, `linescores` one per period played with `value` goals and `period`, `records`); `competitions[0].format` (`regulation`, `overtime` and `shootout` each with `periods`). No venue, broadcasts or leaders (the NFL's competitors have none either).
- **Periods:** a regular-season game has three periods, **one overtime (period 4) and a shootout (period 5)**. A game decided in overtime is final with `period` 4 and `type.detail` "Final/OT", one in a shootout `period` 5 and "Final/SO"; a regulation one 3 and "Final". The shootout is one linescore worth 1 to the winner and 0 to the other side, so the periods add up to the score, as the domain says. The playoffs' overtimes (more than one, no shootout) have not been seen: the adapter reads `format`, and treats `shootout.periods` 0 as no shootout.
- **Records are four numbers, W-OTW-OTL-L** ("1-1-1-0": regulation wins, overtime or shootout wins, overtime or shootout losses, regulation losses), on the scoreboard's `records` and the standings; `record()` turns them into the app's W-L-OT with overtime wins counted as wins ("2-0-1"). The scoreboard's record includes the game when it is final, so it is only passed on for a game not started.
- `site.api.espn.com/apis/v2/sports/hockey/pwhl/standings`: `apis/v2`, like the NFL's (site/v2 is a 404). **No `level`: two conferences straight under `children`, each with `standings.entries`** (Eastern and Western, six teams each in 2026-27, no divisions). Stats by `name`: `gamesPlayed`, `points`, **`wins` (regulation wins only)**, `OTWins`, `OTLosses`, `losses`, `pointsFor`, `pointsAgainst`, `pointDifferential`, `streak` ("W2"). Points are 3 for a regulation win, 2 for an overtime or shootout win, 1 for an overtime or shootout loss. Entries come in ESPN's order (by points); the adapter orders by points, then regulation wins, then goal difference, which is a guess at the league's tiebreaker (not on ESPN), and sets `conferenceRank` from it. No seeds, `gamesBehind` or home and road splits, and no playoff format, so there are no `conferenceBands` and no wild card.
- `site.api.espn.com/apis/site/v2/sports/hockey/pwhl/teams`: the 12 teams (Boston, Detroit, Hamilton, Minnesota, Montréal, New York, Ottawa, San Jose, Seattle, Toronto, Vancouver, Vegas), `abbreviation` BOS, DET, HAM, MIN, MTL, NY, OTT, SJ, SEA, TOR, VAN, VGS; ids are 13xxxx. Not read: the standings have the teams.
- `.../teams/<abbrev>/schedule`: the team's season, about 84 KB with **the preseason's games in it** (`seasonType.name`) and the regular season's 30. The status is on `competitions[0].status`; a competitor's `score` is `{ value, displayValue }` (absent before the game), its team has `logos` and no `logo`. No venue is named anywhere, so the team page has no arena.

## Fixtures

Recorded 2026-12-16 about 12 am ET (the 2026-27 season's first weeks; the league was playing Wednesday's MTL at BOS next):

```sh
cd src/adapters/pwhl/__fixtures__
B=https://site.api.espn.com/apis/site/v2/sports/hockey/pwhl
for d in 20261206 20261213 20261216; do curl -s "$B/scoreboard?dates=$d" -o scoreboard-$d.json; done
# 12-06: TOR at OTT and DET at VGS in overtime, BOS at NY in regulation. 12-13: OTT at HAM in a shootout, SEA at MIN
# in regulation. 12-16: MTL at BOS, scheduled.
curl -s "https://site.api.espn.com/apis/v2/sports/hockey/pwhl/standings" -o standings-now.json
curl -s "$B/teams/TOR/schedule" -o team-TOR-schedule.json
```

Trimmed after recording, keeping everything the adapter reads: scoreboards lose the top-level `leagues` (and, at every level, `links`, `uid`, `guid`, `broadcasts`, `geoBroadcasts`, `highlights`, `notes`, `odds`, `headlines`, `tickets`); the standings and the schedule lose the same, `columns` and `seasons`.

`pwhl.test.ts` makes its live game from the 12-13 regulation final (set to 6:52 left in the 2nd period, the first two periods' goals) because none was on while recording; the contract's live state needs one.

## Still to see

- A live game: `STATUS_IN_PROGRESS` with `period` and `displayClock` is assumed, as the NBA's and NFL's; the end of a period (`STATUS_END_PERIOD`, as the NBA's, assumed: the adapter shows it as an intermission), and a shootout in progress (the label "SO" comes from the format, period 5). Record one during a game (they are mostly in the evening, Eastern time) with `curl -s "$B/scoreboard?dates=<day>"` every minute or so, and add the states to the fixtures.
- A postponed or cancelled game (assumed `STATUS_POSTPONED`), the playoffs (more than one overtime, no shootout, a different standings shape, `seasonType`), a tied game that is not final.
- Whether ESPN fills the box score, goals and rosters later in the season (they were empty for every game checked, 2026-11-22 to 12-15): then game pages, and player pages, are adapter work, not a new source.
