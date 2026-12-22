# Contributing to Hat Trick

Thanks for wanting to help. This guide covers building the app, how the code is laid out, commits and pull requests, adding a league, and release signing. What the app does and how to install it are in the [README](README.md).

## Getting started

Requires Node.js 22.13 or newer.

```sh
git clone https://github.com/peakears/hat-trick.git
cd hat-trick
npm install
npm run format:check
npm run typecheck
npm test
```

### Run it on your phone (quickest)

1. Install **Expo Go** from the Play Store.
2. Run `npm start` and scan the QR code with Expo Go. Your phone and computer must be on the same network (or use `npm start -- --tunnel`).

### Build an APK

Needs the Android SDK and a JDK (installing Android Studio gives you both), and a phone with USB debugging on or an emulator:

```sh
npx expo run:android --variant release
```

This builds the native project into `android/` (not committed) and installs the app. The release build is signed with a debug key, which is fine for your own devices. Android will not install it over an APK from the releases page (different key), so uninstall that first.

The NHL, the PWHL, the NBA, the NFL, the golf tours and the news feeds need no API key or signup. Leagues added later may need a key; you will enter it in the app's settings, where it stays on your device. Never commit API keys to the repo.

## How it works

Data flows up through layers, and only the league adapters know any league's raw API format:

```mermaid
flowchart BT
    subgraph sources["Public APIs"]
        direction LR
        nhlapi["NHL API<br/>api-web.nhle.com"]
        espnapi["ESPN site API"]
        feeds["News outlets'<br/>RSS and Atom feeds"]
    end

    subgraph adapters["League adapters · the only code that knows raw API shapes"]
        direction LR
        nhl["<b>src/adapters/nhl/</b><br/>fetch → validate (zod) → map"]
        espn["<b>src/adapters/espn/</b><br/>shared fetch and validation"]
        nba["<b>src/adapters/nba/</b><br/>map"]
        nfl["<b>src/adapters/nfl/</b><br/>map"]
        pwhl["<b>src/adapters/pwhl/</b><br/>map"]
        golf["<b>src/adapters/golf/</b><br/>map (golf tours)"]
        espn --> nba
        espn --> nfl
        espn --> pwhl
        espn --> golf
    end

    newsrc["<b>src/news/</b><br/>read feeds → merge into stories"]

    domain["<b>src/domain.ts</b><br/>league-agnostic types and the LeagueAdapter contract<br/><i>every adapter passes src/contract/</i>"]

    data["<b>src/data/ · SportsData</b><br/>cache-first reads, freshness, offline fallback,<br/>diagnostics log"]
    store[("AsyncStorage<br/>cached data")]

    ui["<b>src/ui/</b><br/>usePolled, pure screen logic, components"]
    app["<b>app/</b><br/>screens (Expo Router)"]

    nhlapi --> nhl
    espnapi --> espn
    nhl --> domain
    nba --> domain
    nfl --> domain
    pwhl --> domain
    golf --> domain
    feeds --> newsrc --> data
    domain --> data
    data <--> store
    data --> ui --> app

    classDef ext fill:#1f6feb22,stroke:#1f6feb,stroke-width:1.5px
    class nhlapi,espnapi,feeds ext
    style adapters fill:#a371f718,stroke:#a371f7,stroke-width:1.5px
    style sources fill:none,stroke:#1f6feb,stroke-dasharray:4 3
```

- `src/domain.ts`: league-agnostic types and the `LeagueAdapter` contract
- `src/registry.ts`: looks up an adapter by league id
- `src/adapters/nhl/`: the NHL adapter
- `src/adapters/nba/`, `src/adapters/nfl/`, `src/adapters/pwhl/` and `src/adapters/golf/`: the NBA, NFL, PWHL and golf (PGA Tour, LPGA Tour, DP World Tour) adapters, which share ESPN's client in `src/adapters/espn/`
- `src/news/`: News, read from the outlets' RSS and Atom feeds listed in `sources.ts` and merged into one row per story (beside the adapters, as it is not a league's API)
- `src/data/`: on-device cache; refreshes live games every 20 seconds, keeps finished games for days, and serves the last known data when offline
- `src/ui/`: React Native pieces shared by screens, one folder per feature (data and polling, settings, scores, game, standings, tournament, news, notifications, updates and more) plus shared components
- `app/`: the screens, using [Expo Router](https://docs.expo.dev/router/introduction/) (one file per route): the Scores, Standings, Leaders and News tabs, Settings (the gear at the top right), and the game, team, player and tournament pages

Settings (including favourite teams and players) are stored on the device, separately from cached data. Game start reminders are local notifications scheduled on the device, and live scores are checked by the app itself while a followed game is on. What the app sends over the network, and to whom, is in [Privacy](README.md#privacy).

Adding a league means writing a new adapter that implements `LeagueAdapter` and passes the shared contract tests in `src/contract/`. Nothing above it changes: see [Adding a league](#adding-a-league) for the steps.

### Tech stack

- **App:** [Expo](https://expo.dev/) and React Native, written in TypeScript, with [Expo Router](https://docs.expo.dev/router/introduction/) for screens. Scores are set in [Barlow Semi Condensed](https://github.com/jpt/barlow) (SIL Open Font License), bundled with the app.
- **Data:** [zod](https://zod.dev/) validates the responses of the unofficial NHL and ESPN APIs, AsyncStorage holds the on-device cache and settings, and expo-image draws team logos and player photos.
- **Tests and tooling:** [vitest](https://vitest.dev/) (tests run on recorded API responses, never the live API), Prettier, and commitlint with husky for Conventional Commits.
- **Releases:** GitHub Actions builds the APKs, and release-please keeps the release PR and changelog.

## Commits and pull requests

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org), because releases are versioned from them:

| Commit                                             | Example                                 | Release                |
| -------------------------------------------------- | --------------------------------------- | ---------------------- |
| `fix:`                                             | `fix(nhl): handle missing goalie stats` | patch (1.4.0 -> 1.4.1) |
| `feat:`                                            | `feat: add NBA adapter`                 | minor (1.4.0 -> 1.5.0) |
| `feat!:` or `BREAKING CHANGE:` footer              | `feat!: rename Game.startTime`          | major (1.4.0 -> 2.0.0) |
| `docs:`, `test:`, `refactor:`, `chore:`, `ci:` ... | `docs: fix typo`                        | none                   |

`npm install` sets up a git hook that checks each commit message. Releases are made by merging the release PR that release-please keeps open.

Work on a branch from `main`, one feature per pull request. CI runs typecheck and tests on every PR and builds a test APK. When testing with Expo Go, press `r` in the `npm start` terminal (or shake the phone and tap **Reload**) after switching branches: restarting the dev server alone does not reload the app on the phone.

Every pull request also gets a test APK, under **Artifacts** on its CI run. For a branch with no pull request, open **Actions**, pick **Test APK (manual)**, click **Run workflow** and choose the branch. Test APKs are signed with a different key than releases, so Android will not install one over a release (or the other way round): uninstall first.

## Adding a league

Each league is an adapter: a folder that turns one data source into the app's own types. The screens never know which league they are showing. Anything that differs between leagues reaches them as data from the adapter: period labels, which columns are empty, what a standings position means. Adding a league is mostly writing that folder. The NBA ([`src/adapters/nba/`](src/adapters/nba)) is the worked example; copy its layout.

### 1. Pick a data source

- **Free and public**, and allowed to be read by an app like this one. No scraping of pages.
- **Reachable from the phone itself:** the app has no server, so every request goes straight from the device to the source.
- **No key, if possible.** If the source needs one, users enter their own in Settings and it is stored with `expo-secure-store`. Never commit a key, and the app must still work for every other league without one.
- **Enough for the three required screens:** a day's scores, standings and stat leaders. Game, team and player pages are optional.
- Add the source's hosts to the [Privacy](README.md#privacy) section (text and diagram), to the diagram in [How it works](#how-it-works), and to the network rule in `CLAUDE.md`.

### 2. Record fixtures

Tests never call the live API. They run on recorded responses (fixtures) in the adapter's `__fixtures__/` folder.

- Record each endpoint the adapter reads with `curl`, named after the endpoint and what it holds: `scoreboard-<date>.json`, `summary-<gameId>-<final|live|pre>.json`, `standings-now.json`.
- Cover the states the screens show: a scheduled game, a live game (ideally one in overtime and one between periods), a final game, and at least one team and one player.
- Trim what the adapter does not read (links, news, videos) to keep the files small, and write down how you trimmed them.
- In the adapter's own `CLAUDE.md`, record the commands you ran, which endpoint has which field, and what you have not seen yet (postponed games, playoffs). [`src/adapters/nba/CLAUDE.md`](src/adapters/nba/CLAUDE.md) shows the format.

### 3. Write the adapter

One folder, `src/adapters/<league>/`, with the same files as the NHL's. A league from ESPN's site API skips `client.ts`, `errors.ts` and `validate.ts`: its adapter makes requests through `EspnSource` in [`src/adapters/espn/`](src/adapters/espn/), as the NBA's, NFL's and golf tours' do.

| File               | What it does                                                                                              |
| ------------------ | --------------------------------------------------------------------------------------------------------- |
| `constants.ts`     | The league id, base URLs, leader categories, and other fixed lists                                        |
| `client.ts`        | HTTP: builds URLs, sends requests, turns failures into the adapter's error type                           |
| `errors.ts`        | `<League>ApiError` (the request failed) and `<League>ResponseError` (the response was not understood)     |
| `raw-types.ts`     | [zod](https://zod.dev/) schemas for the responses, with a "Verified on <date>" note on each               |
| `validate.ts`      | The validation policy, using the shared helpers in [`src/adapters/validate.ts`](src/adapters/validate.ts) |
| `mappers.ts`       | Raw responses to the app's types in [`src/domain.ts`](src/domain.ts)                                      |
| `adapter.ts`       | The `LeagueAdapter`: fetch, validate, map                                                                 |
| `<league>.test.ts` | Tests on the fixtures, including the contract suite (step 4)                                              |

How strict to be with each field:

- **Core fields fail the response:** ids, teams, scores, game state, standings wins and losses. Use plain zod, so a change in the source shows up as an error instead of wrong scores.
- **Minor fields are dropped with a warning:** a logo, a record, a TV channel. Use `minor()`. The warning reaches **Settings › Diagnostics**.
- **Lists drop bad items, not the whole list:** box score rows, goals, leaders. Use `lenientArray()`.
- **Extras are best effort:** when a screen adds data from a second request (the team page's schedule), catch its failure in the adapter, leave that part out and pass the failure on as a warning, so the rest of the screen still shows.
- Text the user sees uses Canadian spelling, including labels the adapter makes ("Centre", "Defence").

### 4. Pass the contract suite

Every adapter must pass [`src/contract/league-adapter.contract.ts`](src/contract/league-adapter.contract.ts). In your test file, call `runLeagueAdapterContract()` with an adapter served from your fixtures, one whose requests always fail, and the dates and ids you recorded.

- **Required:** `getScores` and a `name` ("National Basketball Association"). Every team sport has `getStandings` and `getLeaders` too; leave them out only when the source has none (the LPGA and DP World tours on ESPN), and the Standings and Leaders tabs say so.
- **Optional features**, one method each (`LeagueFeature` in `domain.ts`): `getStandings`, `getLeaders`, `getGameDetail` (game page and box score), `getPlays` (play-by-play), `getTeam`, `getPlayer`, `getSpotlight`, `getSpecialEvents`, `getProbables` (probable starters by matchup, in your team ids; pass `probableDates`, one with starters named), `getTournaments` (with `getTournament`; pass `tournamentDates` covering a tournament before, during and after, or `tournamentStates` for those a tour recorded between seasons has) and `getScorecard` (pass `scorecards`). Leave a method out and the app hides everything that leads to it (game cards stop opening a page, for example). The suite skips it too; pass `[]` for its inputs.
- Start with scores, standings and leaders, ship, then add the pages one at a time.
- **A feature from a second source**: if the league's own API lacks something another keyless API has (the NHL's probable goalies come from ESPN), keep that source's schemas, mappers and fixtures in a subfolder (`src/adapters/nhl/espn/`), let only `adapter.ts` call both, and join them through domain values (dates, your team ids), never raw shapes. Make it its own optional feature, so a failure there hides only that feature.

### 5. Describe the league's differences as data

These are the places a league differs. Each is a field the adapter fills, never a check in a screen:

- **Periods:** `Game.clock.label` and `PeriodScore.label` are worded by the adapter ("Q1", "2nd", "OT"). A live game lists every regulation period, with `null` scores for the ones not played yet. `Game.situation` says where play stands on a live card (football's down and distance, who has the ball, the red zone), for a sport that has one.
- **Standings:** give each team its full `name` and, if the league has one, a `shortName` (the nickname, which the Standings tab shows). Fill only the columns the league has (`points`, `otLosses`, `ties`, `winPercent`, `gamesBehind`); empty columns are hidden. `conferenceRank` and `conferenceBands` mark seeds and what they mean (the NBA's playoffs, play-in and out). `wildCardSpots` and `wildCardRank` turn on the Wild Card view. `scoreTerms` (football's "PF", "PA", "Point diff") names `goalsFor`, `goalsAgainst` and `goalDifferential` for a league that scores points, and adds those columns to the table (they scroll sideways beside the team when they do not fit).
- **Leaders:** `leaderGroups` splits boards into choices (the NHL's Skaters and Goalies). Each board's `format` and `decimals` say how to show its values. Send each board best first, and the app works out whether lower is better.
- **Game page:** `teamStats`, `scoringPlays` (each score as a play, for a league whose scores are not goals), `performers` (each team's top performer, for a league without three stars) and `standout` (the top performer on a live Scores card), with their lines worded by the adapter ("31 PTS, 8 REB", "2 G, 1 A").
- **Box scores and team stats:** `StatTable` columns are the adapter's, so any sport's stats fit.
- **Positions:** `PlayerDetail.positionName`, in words.
- **A sport without teams playing games** (golf): the adapter answers `getScores` with no games and has the `tournaments` feature instead (`getTournaments` for a day, `getTournament` for the leaderboard page; `scorecard` for a player's holes). Scores draws a tournament card in place of game cards, and the Standings tab a points list of players (`Standings.points`, with `bands`) in place of groups of teams. Leader entries leave out `team`; the player's `flagUrl` and `country` stand in. Such a league's players can be favourites (setup picks them from the points list; reminders use their tee times, live scores the leaderboard), and a player page can fill `recentTournaments`, `ranks` and `seasonSplits` in place of games and seasons. The PGA Tour ([`src/adapters/golf/`](src/adapters/golf)) is the worked example; another tour on ESPN is a `GolfTour` in its `constants.ts`.
- If a sport needs something the domain cannot say, add a domain type first and bump `CACHE_VERSION` in `src/data/sports-data.ts`.

### 6. Register it and give it a colour

- Register the adapter in `getServices()` in [`src/ui/data/sports-data-context.tsx`](src/ui/data/sports-data-context.tsx). It then appears in the league picker at the top of every tab, and in the All view.
- Add its colour to `LEAGUE_TINTS` in [`src/ui/theme/palette.ts`](src/ui/theme/palette.ts): one shade for light and one for dark and pure black. `npm test` checks it reads on cards, the page and sunken panels in every scheme. It marks the league's name and bars only, never a fill under text.
- News: add the league's outlets to `NEWS_SOURCES` in [`src/news/sources.ts`](src/news/sources.ts) (public RSS or Atom feeds, checked from a phone's network), each recorded as a fixture in `src/news/__fixtures__/` with its article text removed, and name them in the README's Features and Privacy. Until then the News tab says the league has none.
- Team colours (optional): if ESPN's team list for the league has `color` and `alternateColor`, add it to `LEAGUES` in [`scripts/team-colors/generate.py`](scripts/team-colors/generate.py) and rerun it (`python3 -I scripts/team-colors/generate.py`); the table in `src/ui/theme/team-colors-data.ts` is generated, and a team without colours simply has no mark.
- Team ids only need to be unique within the league: favourites are stored as `league:team`, so a `BOS` in two leagues is fine.
- Game start reminders work for every league: set `gameStartTerm` on the adapter ("Puck drop", "Tip-off") for the reminder's words, or it reads "Game start". Live scores work for every league too: `liveAlerts` says what to announce, each score (with the scorer, from the game page's goal list) or, for a sport that scores too often, late lead changes and overtime from the scores alone (with `regulationPeriods`), or each score named by its points from the scores alone (`pointScores`: football's touchdowns, with `bonus` for the conversion that follows one).

### 7. Before opening the pull request

- [ ] `npm run typecheck`, `npm test` and `npm run format:check` pass.
- [ ] `CI=1 npx expo export --platform android --output-dir <tmp dir>` bundles.
- [ ] On a phone, with the test APK from the pull request: the league picker, Scores (All and the league alone), Standings, Leaders, and each page the adapter has, in light and dark, with the spoiler shield on and off.
- [ ] The README's Features list and Privacy section name the league and its source.
- [ ] The adapter's `CLAUDE.md` lists its endpoints, fixtures and what is still unverified.

## Release signing (maintainers)

**Contributors never need this, and it is already set up.** Releases are built and signed by CI (`.github/workflows/android-apk.yml`) with one release key, stored in the repository's secrets. Pull requests and test APKs use a debug key and need no secrets.

This section is only for restoring those secrets, for example if they are deleted from the repository. Android installs an update only over an APK signed with the same key, so:

- **If you have the backed-up keystore:** run only the `base64` line below on it, then add the four secrets again. Users notice nothing.
- **If the keystore itself is lost:** a new key is the only way, and every user then has to uninstall the app and install it again (losing their settings) to get updates. Avoid this by keeping a backup of the keystore and its password somewhere safe.

The `keytool` line creates a new key (only when the old one is lost); the `base64` line turns a keystore into the text the first secret holds:

```sh
keytool -genkeypair -v -keystore hat-trick-release.keystore -alias hat-trick \
  -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 hat-trick-release.keystore   # macOS: base64 -i hat-trick-release.keystore
```

Add four repository secrets (Settings > Secrets and variables > Actions):

| Secret                      | Value                                                                               |
| --------------------------- | ----------------------------------------------------------------------------------- |
| `ANDROID_KEYSTORE_BASE64`   | the keystore, base64-encoded                                                        |
| `ANDROID_KEYSTORE_PASSWORD` | the keystore password                                                               |
| `ANDROID_KEY_ALIAS`         | `hat-trick`                                                                         |
| `ANDROID_KEY_PASSWORD`      | the key password (the same as the keystore password unless you set a different one) |

Never commit the keystore (`*.keystore` is in `.gitignore`). Releases are created as drafts and published only after the signed APK is attached. If the secrets are missing or the build fails, the release stays an unpublished draft (visible only to maintainers) and the workflow says why.
