# Golf adapter (PGA Tour, LPGA Tour, DP World Tour)

Facts about ESPN's golf data that the code depends on. Loaded only when working in this folder; the root CLAUDE.md has the rules (validation policy, fixtures first, CACHE_VERSION). The client, errors and validation are the shared `src/adapters/espn/` layer, as for the NBA and NFL.

ESPN's golf API: unofficial and undocumented, no key, and **reachable from Claude sessions**, so fixtures are recorded here with curl. The core API (`sports.core.api.espn.com`) is blocked by the cloud network, and nothing here needs it.

Golf is the first league that is not two teams playing a game: a tournament has a field of players. Each tour is a league of its own (`GolfTour` in `constants.ts`: the app's id, ESPN's slug, `pga`, `lpga`, `eur`), served by one `GolfAdapter`; every endpoint below takes the tour's slug in place of `pga`, except the stats, which are the PGA Tour's only (`PgaAdapter` adds standings and leaders). The adapter answers `getScores` with no games and has the `tournaments` feature (`getTournaments`, `getTournament`) and `scorecard` instead; standings are a points list of players (`Standings.points`, the FedEx Cup) with no `groups`; leader entries have no `team` (the player's `flagUrl` and `country` stand in).

## Which endpoint has what

- `site.api.espn.com/apis/site/v2/sports/golf/pga/scoreboard?dates=<year>0101`: **only for the season calendar**, `leagues[0].calendar[]` (`id`, `label`, `startDate`, `endDate`: "2026-12-03T08:00Z" to "2026-12-06T08:00Z", the date part is the day, both inclusive). January 1 has no event, so the answer is about 12 KB. A day of a tournament returns every player's every hole (`?dates=20261115`: 120 players, 700 KB), and a whole year (`?dates=2026`) is 31 MB: never ask for either. 49 events in 2026 (The Sentry, January 8, to Q-School, December 10 to 13), including unofficial ones (the Hero World Challenge, no FedEx points). The 2027 calendar has 37 events so far. Kept in memory for 6 hours (`CALENDAR_TTL_MS`); events overlap in an opposite-field week, so a day can have two.
- `site.web.api.espn.com/apis/site/v2/sports/golf/leaderboard?league=pga&event=<id>`: the leaderboard, **no holes**. 36 KB for 20 players, 230 KB for 120. Without `event` it is the current one. `events[0]`: `name`, `date` and `endDate` (midnight ET of the first and last day), `displayPurse`, `status.type.state`, `tournament` (`numberOfRounds`, `cutRound` (0: no cut), `cutScore` (to par as a number: 2 for +2), `cutCount` (how many made it), set once the cut is made, `major`), `courses[]` (`name`, `shotsToPar` par, `host`, the holes' pars and yards, not read), `defendingChampion.athlete`. `competitions[0].status` (`period`, the round on, 0 before the start; `type.detail` "Round 1 - In Progress", "Final", "December 3 - 6" before). **Once a round's play is over, the competition's status is `STATUS_PLAY_COMPLETE`, state `post` ("Round 2 - Play Complete") until the next round starts, while the event's stays `in`**: the tournament's status comes from the event, and the competition's `STATUS_PLAY_COMPLETE` only sets `roundComplete` (on, but not shown as live). By then every player still in it is `STATUS_SCHEDULED` for the next round, with its tee time, and those who missed the cut are `STATUS_CUT`. `competitors[]`:
  - **The list is in no order.** `sortOrder` is the leaderboard's (1 first; missed cuts, then withdrawals, last).
  - `status`: `period` (the player's round), `teeTime` and `startHole` (1 or 10) for the next or current round, `thru` (0 before the start, 18 when done), `position.displayName` ("T3", "-" before the start and once out), `type`: `STATUS_SCHEDULED` (pre; **also between rounds**, with `period` the next round and `score` and `scoreToPar` the total so far), `STATUS_IN_PROGRESS` (in), `STATUS_FINISH` (post, "F"; **also for a round finished while others still play it**: `period` stays that round, `thru` 18, and no next tee time until the round's play is complete), and **`STATUS_CUT` for both a missed cut and a withdrawal**, told apart by `shortDetail` ("CUT", "WD") and `description` ("Missed Cut", "Withdrawn"). Not seen yet: a disqualification ("DQ" assumed), a playoff, a suspended round.
  - **`score.displayValue` is not the total to par**: live, the leader at -2 read "E", and a withdrawn player's read -2 at -1. The `statistics` entry `scoreToPar` is, matching the sum of the rounds for every player in the fixtures ("-" before the start). `score.value` is not strokes so far either: after round 1 it leaves out the round in progress (Scheffler 134 after 67, 67 and 41 strokes into round 3), so the total is summed from `linescores`.
  - `linescores[]`, one per round: `value` strokes, `displayValue` to par ("-4"), `teeTime`; a round in progress counts the holes played (7 after 2), a round not played has no value, or `value` 0 and "-" (round 2 between rounds, with its `teeTime`). A withdrawal's last round is partial (C.T. Pan, 25 strokes over 6 holes), so the round a withdrawn player was on is not counted unless `thru` is 18.
  - `statistics`: `scoreToPar`, `officialAmount` (prize money once final, "--" before), `cupPoints`. `movement`: places gained this round. `athlete`: `displayName`, `headshot.href`, `flag` (`href`, `alt` the country).
- `site.web.api.espn.com/apis/site/v2/sports/golf/pga/leaderboard/<event>/playersummary?player=<id>`: one player's card, 4 to 16 KB. `profile` (`headshot` is a plain URL here), `rounds[]` (every round of the event: `period`, `value` strokes, `displayValue` to par, `teeTime`, `linescores[]` one per hole played: `period` the hole number, `value` strokes, `par`, `scoreType.name` "BIRDIE", "TRIPLE_BOGEY"; the result is worked out from strokes and par instead). A round not started has `value` 0, "-" and no holes. 404 for a player not in the event (the error body names the core API's competitor URL).
- `site.web.api.espn.com/apis/common/v3/sports/golf/pga/statistics/byathlete?limit=N&sort=general.<stat>:<asc|desc>`: season stats, the FedEx Cup and every leader board. One group, `general`, with `names` amount, cupPoints, tournamentsPlayed, roundsPlayed, cutsMade, topTenFinishes, wins, scoringAverage, yardsPerDrive, driveAccuracyPct, greensInRegPct (both 0-100), strokesPerHole, sandSaves (always 0), savePct, birdiesPerRound; `values` (numbers, null for none) and `totals` (as shown: "$30,937,524"). 221 players; pages of `limit` (`pagination`). Sorting works on any stat (scoring average with `:asc`). Between seasons it is the season just played (`requestedSeason` 2026 on 2026-12-03; 2027 starts January 21).
- **The LPGA and DP World tours (checked 2026-12-07):** the calendar, leaderboards, scorecards and athlete pages work under `lpga` and `eur`. The stats endpoint answers both with no `athletes` (LPGA's 500s without `season=2027`), and `apis/v2/sports/golf/<slug>/standings` has empty `children`: no points race, so those tours have no standings or leaders. `site/v3/sports/golf/lpga/leaders` has LPGA top-10 boards, of which only the money list, wins, top 10s and cuts made hold real numbers (#205); it is 404 for `eur`. **The DP World Tour's season starts the November before the year it is named for**: its 2027 calendar (`?dates=20270101`) opens with the November 26, 2026 event, and the 2026 one ends November 15, so a date past the end of its year's calendar is looked up in the next year's too. Its December 3 week had two events (the Australian Open and the Nedbank). The LPGA's 2027 Tournament of Champions has 3 rounds (`numberOfRounds`). Player overviews: an LPGA player's splits are "Majors" (with no `stats` for Nelly Korda, so `stats` is optional) and "LPGA"; a DP World Tour player's are "Majors" and "PGA Tour" (all zeros for one who plays only in Europe; a split with 0 events is left out), with `recentTournaments` under `eur`. `statsSummary` has the FedEx Cup's `cupPoints` with no rank for an LPGA player; the rank list names the race only for a tour with `pointsName`.
- 404 or 500: `golf/pga/summary`, `golf/pga/leaderboard` (without the event path), `golf/pga/schedule`, `golf/pga/calendar`, `golf/pga/rankings` (no world ranking on ESPN), `athletes/<id>/stats`, `athletes/<id>/results`. `apis/v2/sports/golf/pga/standings` answers with empty `children`.
- `site.web.api.espn.com/apis/common/v3/sports/golf/pga/athletes/<id>?region=us&lang=en` (player page, 2 to 3 KB once trimmed, 55 KB raw): `athlete` with `displayDOB` (**month first only with `region=us`**: without it "21/6/1996" came back), `displayBirthPlace` (padded with spaces: "Dallas, Texas "), `displayHeight` (`6' 3"`), `displayWeight` ("200 lbs"; absent for MacIntyre), `turnedPro`, `college.name`, `hand.abbreviation` ("L", "R"), `flag`, `status.type` ("active"), and `statsSummary.statistics` (scoring average, earnings, FedEx Cup points, each with `rankDisplayValue` "1st"); `season.year`.
- `.../athletes/<id>/overview?region=us&lang=en` (the page's extra, 130 to 200 KB raw, most of it news): `statistics` (`labels` EVENTS, CUTS, TOP10, WINS, AVG, EARNINGS; `splits` "PGA Tour" and "Majors", values as strings), `recentTournaments` (one per tour played this season, `slug` "pga" or "eur", each with up to five `eventsStats`, newest first: `competitions[0].competitors[0]` is the player, `status` as on a leaderboard (STATUS_CUT with `shortDetail` "WD" for MacIntyre's St. Jude), `stats` by name: `scoreToPar`, `amount` ("--" unpaid), `cupPoints`), `seasonRankings.categories` (amount, birdiesPerRound, holesPerEagle, yardsPerDrive, puttsGirAvg, driveAccuracyPct, greensHit, sandSaves (always 0), totalDrives, each with `rankDisplayValue`), and `nextTournament` (the current event with its course's every hole; trimmed from the fixtures, not read).

## Fixtures

Recorded 2026-12-03, trimmed with the script below (drops `links`, `uid`, `guid`, `$ref`, `news`, `logos`, broadcasts and highlights; written compactly) and the stat boards cut to 25 players (the FedEx Cup to 50):

```sh
cd src/adapters/golf/__fixtures__
W=https://site.web.api.espn.com; A=https://site.api.espn.com/apis/site/v2/sports/golf/pga
curl -s "$A/scoreboard?dates=20260101" -o scoreboard-20260101.json                           # the 2026 calendar
# Hero World Challenge (20 players, no cut): before the first tee time; then 16:35 UTC, the first groups on holes 2-3
curl -s "$W/apis/site/v2/sports/golf/leaderboard?league=pga&event=401850982" -o leaderboard-401850982-pre.json
curl -s "$W/apis/site/v2/sports/golf/leaderboard?league=pga&event=401850982" -o leaderboard-401850982-live.json
# 2026-12-04 16:09 UTC: round 2's first four players on holes 1-2, the other 16 waiting (scheduled, with their total)
curl -s "$W/apis/site/v2/sports/golf/leaderboard?league=pga&event=401850982" -o leaderboard-401850982-between.json
# 2026-12-05 02:04 UTC: round 2's play complete, all 20 scheduled for round 3 with its tee times
curl -s "$W/apis/site/v2/sports/golf/leaderboard?league=pga&event=401850982" -o leaderboard-401850982-round2-complete.json
# 2026-12-05 16:43 UTC: round 3's first group on hole 3; Justin Thomas withdrawn before round 3 (STATUS_CUT, "WD",
# period 3, thru 0, round 3 sent as 0 and "-")
curl -s "$W/apis/site/v2/sports/golf/leaderboard?league=pga&event=401850982" -o leaderboard-401850982-round3-wd.json
# 2026-12-05 20:30 UTC: round 3, 7 players finished ("F", thru 18), 12 on holes 11-16, Thomas still WD
curl -s "$W/apis/site/v2/sports/golf/leaderboard?league=pga&event=401850982" -o leaderboard-401850982-round3-live.json
# The DP World Tour's Australian Open at the 02:04 UTC recording: round 2 complete, 72 of 156 made the cut at +2; trimmed by hand
# to sortOrder 1-5, 70-75 and the last two, as it is 244 KB
curl -s "$W/apis/site/v2/sports/golf/leaderboard?league=eur&event=401921632" -o leaderboard-eur-401921632-cut.json
# Austin Championship, final (2026-11-12 to 15): 120 players, cut at -4 after round 2, 5 withdrawals
curl -s "$W/apis/site/v2/sports/golf/leaderboard?league=pga&event=401850980" -o leaderboard-401850980-final.json
P="$W/apis/site/v2/sports/golf/pga/leaderboard"
curl -s "$P/401850982/playersummary?player=11378" -o playersummary-401850982-11378-live.json  # MacIntyre, thru 2
curl -s "$P/401850982/playersummary?player=10140" -o playersummary-401850982-10140-pre.json   # Schauffele, not started
curl -s "$P/401850982/playersummary?player=9478" -o playersummary-401850982-9478-between.json  # Scheffler, R1 done
curl -s "$P/401850982/playersummary?player=4848" -o playersummary-401850982-4848-wd.json       # Thomas, WD before R3
curl -s "$P/401850982/playersummary?player=11378" -o playersummary-401850982-11378-round3.json # MacIntyre, R3 done
curl -s "$P/401850980/playersummary?player=10057" -o playersummary-401850980-10057-final.json # Ramey, the winner
curl -s "$P/401850980/playersummary?player=10048" -o playersummary-401850980-10048-cut.json   # missed the cut
curl -s "$P/401850980/playersummary?player=6017" -o playersummary-401850980-6017-wd.json      # C.T. Pan, WD in round 2
A="$W/apis/common/v3/sports/golf/pga/athletes"; Q="region=us&lang=en"
for id in 9478 11378; do  # Scottie Scheffler; Robert MacIntyre (no weight, a WD in his recent events)
  curl -s "$A/$id?$Q" -o athlete-$id.json
  curl -s "$A/$id/overview?$Q" -o athlete-$id-overview.json
done
S="$W/apis/common/v3/sports/golf/pga/statistics/byathlete?limit=50&sort=general"
for s in cupPoints:desc scoringAverage:asc yardsPerDrive:desc driveAccuracyPct:desc greensInRegPct:desc birdiesPerRound:desc amount:desc; do
  curl -s "$S.$s" -o "stats-${s%%:*}.json"
done
```

Trim script (run from outside the folder, with `python3 -I trim.py *.json`):

```python
import json, sys
DROP = {"links", "uid", "guid", "$ref", "news", "logos", "highlights", "broadcasts", "geoBroadcasts", "glossary",
        "hasStream", "isPlayoff", "onWatchESPN", "featured", "event", "headlines"}
def trim(v):
    if isinstance(v, dict): return {k: trim(x) for k, x in v.items() if k not in DROP}
    if isinstance(v, list): return [trim(x) for x in v]
    return v
for path in sys.argv[1:]:
    data = json.load(open(path))
    json.dump(trim(data), open(path, "w"), separators=(",", ":"), ensure_ascii=False)
```

The athlete files were trimmed with `"videos", "playerSwitcher", "quicklinks", "nextTournament", "courses"` added to `DROP`. Add them only for those: a leaderboard's `courses` is read.

The LPGA and DP World Tour fixtures (`tours.test.ts`), recorded 2026-12-07 with the same trim (finals cut to the top 20 and anyone withdrawn); the LPGA was between seasons, so none is live:

```sh
W=https://site.web.api.espn.com; A=https://site.api.espn.com/apis/site/v2/sports/golf; L="$W/apis/site/v2/sports/golf/leaderboard"
for t in lpga eur; do for y in 2026 2027; do curl -s "$A/$t/scoreboard?dates=${y}0101" -o scoreboard-$t-${y}0101.json; done; done
curl -s "$L?league=lpga&event=401835177" -o leaderboard-lpga-401835177-final.json  # CME Group Tour Championship
curl -s "$L?league=lpga&event=401929307" -o leaderboard-lpga-401929307-pre.json    # 2027 Tournament of Champions
curl -s "$L?league=eur&event=401921633" -o leaderboard-eur-401921633-final.json    # Nedbank Golf Challenge
curl -s "$L?league=eur&event=401921634" -o leaderboard-eur-401921634-pre.json      # Mauritius Open
curl -s "$W/apis/site/v2/sports/golf/lpga/leaderboard/401835177/playersummary?player=10982" -o playersummary-lpga-401835177-10982-final.json
curl -s "$W/apis/site/v2/sports/golf/eur/leaderboard/401921633/playersummary?player=10838" -o playersummary-eur-401921633-10838-final.json
for x in "lpga 9012" "eur 10838"; do set -- $x  # Nelly Korda; Ewen Ferguson
  curl -s "$W/apis/common/v3/sports/golf/$1/athletes/$2?region=us&lang=en" -o athlete-$1-$2.json
  curl -s "$W/apis/common/v3/sports/golf/$1/athletes/$2/overview?region=us&lang=en" -o athlete-$1-$2-overview.json
done
```

A tournament before its start is Q-School (401909147, December 10) in the tests: the Hero's pre-round leaderboard stands in for it, renamed and moved (`fixtureFor` in `pga.test.ts`).

## Still to see

- The last round: a player finished while others play it (`STATUS_FINISH`, as in round 3?), the moment the event turns final, a PGA Tour cut live (seen only on the DP World Tour), a playoff, a suspended round (weather), a disqualification.
- An opposite-field week (two events on one day) and a major (`major: true`).
- A full-field leaderboard live (size while 150 players are on the course).
- An LPGA tournament live (none was when recorded), and an LPGA or DP World Tour points race anywhere on ESPN.
