# Hat Trick

A clean, open-source sports scores app for Android: the NHL, the NBA and the NFL, and more leagues later.

Everything runs on your device: the app talks to public sports APIs directly (the NHL's and ESPN's), with no backend server to host. No account, no ads, no tracking.

> **Status: released.** Hat Trick works on Android phones with the NHL, the NBA and the NFL. Download the latest APK from [Releases](https://github.com/peakears/hat-trick/releases) (see [Install](#install)). New features are on the [Roadmap](#roadmap).

<!-- TODO: screenshots row (docs/screenshots/), once the logo question is settled -->

## Why Hat Trick?

I love sports, and I'm a developer learning to build software with agentic AI tools. The scores apps I use do the job, but they come with tracking, ads and little say over how they look or work. Hat Trick is my take on the same idea without those: a scores app that is free, open source and yours to set up the way you like. It has been a lot of fun to build something real from free public APIs, with no backend of its own.

## Features

Every league (NHL, NBA and NFL):

- **Scores** for any day, with live clocks, each period's score and the top performer so far
- **Game pages** with the score by period and a box score
- **Standings** by division, conference or league, with playoff spots marked
- **Stat leaders** in each league's own categories
- **Team pages** with the next game, record, recent results and season stats
- **Player pages** with this season, the last five games and career stats
- **All leagues on one Scores screen**, or one at a time
- **Favourite teams**, shown first on Scores and marked in Standings
- **Game start reminders** before your teams' games, even with the app closed
- **Live scores in a notification** while your teams play, with scoring alerts
- **Spoiler shield** that hides scores until you tap Show, for games you watch on delay
- **Quiet hours** with no reminders or alerts overnight
- **Your look:** light, dark or pure black, six accent colours, logos on or off, 12- or 24-hour time
- **Works offline** with the last data it fetched
- **Update notice** that downloads and installs new releases for you

By league:

- **NHL:** three stars, goal-by-goal and penalty summaries, play-by-play, recap and condensed game videos, TV channels (Canada or US), special games like the Winter Classic, the wild card race and a player spotlight
- **NBA:** play-in bands in the standings, and starters and bench in the box score
- **NFL:** down and distance with the red zone marked, every score with the score after it, and passing, rushing, receiving, defence and kicking tables

## Install

Hat Trick is for Android phones running Android 7.0 or newer. There is no iOS version.

Each [release](https://github.com/peakears/hat-trick/releases) has an APK attached (`hat-trick-vX.Y.Z.apk`).

1. On your Android phone, open the latest release and download the `.apk`.
2. Open the downloaded file. Android asks you to allow installs from that app (your browser or Files): allow it, then tap **Install**.
3. To update, install the newer APK the same way. It replaces the old version and keeps your data. The app shows a notice when a newer release is available, and can install it for you (Android asks once to allow installs from Hat Trick).

Android may warn that the app is from an unknown developer, because it is not from the Play Store. That is expected for a sideloaded app.

Every pull request also gets a test APK, under **Artifacts** on its CI run. For a branch with no pull request, open **Actions**, pick **Test APK (manual)**, click **Run workflow** and choose the branch. Test APKs are signed with a different key than releases, so Android will not install one over a release (or the other way round): uninstall first.

## Privacy

No account, no ads, no analytics and no tracking. Your settings, favourite teams, cached scores and the diagnostics log stay on your phone (the log leaves it only if you share it).

The app connects to only three places:

- **The NHL's public API** and image server, for NHL data, logos and photos.
- **ESPN's public API** and image server, for NBA and NFL data, logos and photos, and only when you use those leagues (open them, or follow one of their teams).
- **GitHub**, at most once a day, to see whether a newer release exists (you can turn this off in Settings). An update is downloaded only when you tap Update, only from this project's GitHub releases, and Android's installer accepts it only if it is signed with the same release key.

Game start reminders are local notifications scheduled on the phone, and live scores are checked by the app itself. Your TV channel country comes from the phone's region setting, with no location permission. Videos are not played in the app: tapping one opens nhl.com's own page in a browser tab.

## Roadmap

What each version added is on the [Releases page](https://github.com/peakears/hat-trick/releases) and in [CHANGELOG.md](CHANGELOG.md).

Planned (each links to its issue):

- [Starting goalies](https://github.com/peakears/hat-trick/issues/30) on upcoming games
- [French translation](https://github.com/peakears/hat-trick/issues/86), with French team, city and arena names from the NHL API
- [Betting odds](https://github.com/peakears/hat-trick/issues/7), if a usable source exists (off by default)
- [More customization](https://github.com/peakears/hat-trick/issues/53) in Settings (colours, what each game card shows)
- [Alternate app icons](https://github.com/peakears/hat-trick/issues/9), picked in Settings
- [More leagues](https://github.com/peakears/hat-trick/issues/8) ([golf](https://github.com/peakears/hat-trick/issues/167) next)

See the [changelog](CHANGELOG.md) for what changed in each release.

## Support

Hat Trick is free, with no ads or paid features. If you enjoy it, you can [buy me a coffee on Ko-fi](https://ko-fi.com/peakears).

[![Support me on Ko-fi](https://img.shields.io/badge/Ko--fi-buy%20me%20a%20coffee-FF5E5B?logo=ko-fi&logoColor=white)](https://ko-fi.com/peakears)

## Disclaimer

This project is not affiliated with, endorsed by, or connected to the National Hockey League, the National Basketball Association, the National Football League, ESPN or any team. NHL, NBA, NFL and team names and logos are trademarks of their respective owners, and player photos belong to the NHL, the NBA, the NFL or ESPN. The app uses unofficial public APIs (`api-web.nhle.com` and ESPN's) that may change or stop working without notice. The repository contains no league logos, player photos or other trademarked assets; these images are loaded from the API at runtime.

This is a free, non-commercial project for personal use.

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

The NHL, the NBA and the NFL need no API key or signup. Leagues added later may need a key; you will enter it in the app's settings, where it stays on your device. Never commit API keys to the repo.

## How it works

Data flows up through layers, and only the bottom layer knows any league's raw API format:

```
league adapters -> domain model -> on-device cache -> app UI
```

- `src/domain.ts`: league-agnostic types and the `LeagueAdapter` contract
- `src/registry.ts`: looks up an adapter by league id
- `src/adapters/nhl/`: the NHL adapter
- `src/adapters/nba/` and `src/adapters/nfl/`: the NBA and NFL adapters, which share ESPN's client in `src/adapters/espn/`
- `src/data/`: on-device cache; refreshes live games every 20 seconds, keeps finished games for days, and serves the last known data when offline
- `src/ui/`: React Native pieces shared by screens, one folder per feature (data and polling, settings, scores, game, standings, notifications, updates and more) plus shared components
- `app/`: the screens, using [Expo Router](https://docs.expo.dev/router/introduction/) (one file per route): the Scores, Standings, Leaders and Settings tabs, and the game page

Settings (including favourite teams) are stored on the device, separately from cached data. Game start reminders are local notifications scheduled on the device, and live scores are checked by the app itself while a followed game is on. What the app sends over the network, and to whom, is in [Privacy](#privacy).

Adding a league means writing a new adapter that implements `LeagueAdapter` and passes the shared contract tests in `src/contract/`. Nothing above it changes: see [Adding a league](#adding-a-league) for the steps.

### Tech stack

- **App:** [Expo](https://expo.dev/) and React Native, written in TypeScript, with [Expo Router](https://docs.expo.dev/router/introduction/) for screens. Scores are set in [Barlow Semi Condensed](https://github.com/jpt/barlow) (SIL Open Font License), bundled with the app.
- **Data:** [zod](https://zod.dev/) validates the responses of the unofficial NHL and ESPN APIs, AsyncStorage holds the on-device cache and settings, and expo-image draws team logos and player photos.
- **Tests and tooling:** [vitest](https://vitest.dev/) (tests run on recorded API responses, never the live API), Prettier, and commitlint with husky for Conventional Commits.
- **Releases:** GitHub Actions builds the APKs, and release-please keeps the release PR and changelog.

## Contributing

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org), because releases are versioned from them:

| Commit                                             | Example                                 | Release                    |
| -------------------------------------------------- | --------------------------------------- | -------------------------- |
| `fix:`                                             | `fix(nhl): handle missing goalie stats` | patch (0.1.0 -> 0.1.1)     |
| `feat:`                                            | `feat: add NBA adapter`                 | minor (0.1.0 -> 0.2.0)     |
| `feat!:` or `BREAKING CHANGE:` footer              | `feat!: rename Game.startTime`          | major (minor while on 0.x) |
| `docs:`, `test:`, `refactor:`, `chore:`, `ci:` ... | `docs: fix typo`                        | none                       |

`npm install` sets up a git hook that checks each commit message. Releases are made by merging the release PR that release-please keeps open.

Work on a branch from `main`, one feature per pull request. CI runs typecheck and tests on every PR and builds a test APK. When testing with Expo Go, press `r` in the `npm start` terminal (or shake the phone and tap **Reload**) after switching branches: restarting the dev server alone does not reload the app on the phone.

### Adding a league

Each league is an adapter: a folder that turns one data source into the app's own types. The screens never know which league they are showing. Anything that differs between leagues reaches them as data from the adapter: period labels, which columns are empty, what a standings position means. Adding a league is mostly writing that folder. The NBA ([`src/adapters/nba/`](src/adapters/nba)) is the worked example; copy its layout.

#### 1. Pick a data source

- **Free and public**, and allowed to be read by an app like this one. No scraping of pages.
- **Reachable from the phone itself:** the app has no server, so every request goes straight from the device to the source.
- **No key, if possible.** If the source needs one, users enter their own in Settings and it is stored with `expo-secure-store`. Never commit a key, and the app must still work for every other league without one.
- **Enough for the three required screens:** a day's scores, standings and stat leaders. Game, team and player pages are optional.
- Add the source's hosts to the [Privacy](#privacy) section, and to the network rule in `CLAUDE.md`.

#### 2. Record fixtures

Tests never call the live API. They run on recorded responses (fixtures) in the adapter's `__fixtures__/` folder.

- Record each endpoint the adapter reads with `curl`, named after the endpoint and what it holds: `scoreboard-<date>.json`, `summary-<gameId>-<final|live|pre>.json`, `standings-now.json`.
- Cover the states the screens show: a scheduled game, a live game (ideally one in overtime and one between periods), a final game, and at least one team and one player.
- Trim what the adapter does not read (links, news, videos) to keep the files small, and write down how you trimmed them.
- In the adapter's own `CLAUDE.md`, record the commands you ran, which endpoint has which field, and what you have not seen yet (postponed games, playoffs). [`src/adapters/nba/CLAUDE.md`](src/adapters/nba/CLAUDE.md) shows the format.

#### 3. Write the adapter

One folder, `src/adapters/<league>/`, with the same files as the NHL's. A league from ESPN's site API skips `client.ts`, `errors.ts` and `validate.ts`: its adapter makes requests through `EspnSource` in [`src/adapters/espn/`](src/adapters/espn/), as the NBA's and NFL's do.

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

#### 4. Pass the contract suite

Every adapter must pass [`src/contract/league-adapter.contract.ts`](src/contract/league-adapter.contract.ts). In your test file, call `runLeagueAdapterContract()` with an adapter served from your fixtures, one whose requests always fail, and the dates and ids you recorded.

- **Required:** `getScores`, `getStandings`, `getLeaders`, and a `name` ("National Basketball Association").
- **Optional features**, one method each (`LeagueFeature` in `domain.ts`): `getGameDetail` (game page and box score), `getPlays` (play-by-play), `getTeam`, `getPlayer`, `getSpotlight`, `getSpecialEvents`. Leave a method out and the app hides everything that leads to it (game cards stop opening a page, for example). The suite skips it too; pass `[]` for its inputs.
- Start with the three required screens, ship, then add the pages one at a time.

#### 5. Describe the league's differences as data

These are the places a league differs. Each is a field the adapter fills, never a check in a screen:

- **Periods:** `Game.clock.label` and `PeriodScore.label` are worded by the adapter ("Q1", "2nd", "OT"). A live game lists every regulation period, with `null` scores for the ones not played yet. `Game.situation` says where play stands on a live card (football's down and distance, who has the ball, the red zone), for a sport that has one.
- **Standings:** give each team its full `name` and, if the league has one, a `shortName` (the nickname, which the Standings tab shows). Fill only the columns the league has (`points`, `otLosses`, `ties`, `winPercent`, `gamesBehind`); empty columns are hidden. `conferenceRank` and `conferenceBands` mark seeds and what they mean (the NBA's playoffs, play-in and out). `wildCardSpots` and `wildCardRank` turn on the Wild Card view. `scoreTerms` (football's "PF", "PA", "Point diff") names `goalsFor`, `goalsAgainst` and `goalDifferential` for a league that scores points, and adds those columns to the table (they scroll sideways beside the team when they do not fit).
- **Leaders:** `leaderGroups` splits boards into choices (the NHL's Skaters and Goalies). Each board's `format` and `decimals` say how to show its values. Send each board best first, and the app works out whether lower is better.
- **Game page:** `teamStats`, `scoringPlays` (each score as a play, for a league whose scores are not goals), `performers` (each team's top performer, for a league without three stars) and `standout` (the top performer on a live Scores card), with their lines worded by the adapter ("31 PTS, 8 REB", "2 G, 1 A").
- **Box scores and team stats:** `StatTable` columns are the adapter's, so any sport's stats fit.
- **Positions:** `PlayerDetail.positionName`, in words.
- If a sport needs something the domain cannot say (golf has no home and away), add a domain type first and bump `CACHE_VERSION` in `src/data/sports-data.ts`.

#### 6. Register it and give it a colour

- Register the adapter in `getServices()` in [`src/ui/data/sports-data-context.tsx`](src/ui/data/sports-data-context.tsx). It then appears in the league row on Scores, Standings and Leaders, and in the All view.
- Add its colour to `LEAGUE_TINTS` in [`src/ui/theme/palette.ts`](src/ui/theme/palette.ts): one shade for light and one for dark and pure black. `npm test` checks it reads on cards, the page and sunken panels in every scheme. It marks the league's name and bars only, never a fill under text.
- Team ids only need to be unique within the league: favourites are stored as `league:team`, so a `BOS` in two leagues is fine.
- Game start reminders work for every league: set `gameStartTerm` on the adapter ("Puck drop", "Tip-off") for the reminder's words, or it reads "Game start". Live scores work for every league too: `liveAlerts` says what to announce, each score (with the scorer, from the game page's goal list) or, for a sport that scores too often, late lead changes and overtime from the scores alone (with `regulationPeriods`), or each score named by its points from the scores alone (`pointScores`: football's touchdowns, with `bonus` for the conversion that follows one).

#### 7. Before opening the pull request

- [ ] `npm run typecheck`, `npm test` and `npm run format:check` pass.
- [ ] `CI=1 npx expo export --platform android --output-dir <tmp dir>` bundles.
- [ ] On a phone, with the test APK from the pull request: the league row, Scores (All and the league alone), Standings, Leaders, and each page the adapter has, in light and dark, with the spoiler shield on and off.
- [ ] The README's Features list and Privacy section name the league and its source.
- [ ] The adapter's `CLAUDE.md` lists its endpoints, fixtures and what is still unverified.

### Release signing (maintainers)

Releases are built by CI (`.github/workflows/android-apk.yml`) and signed with one release key. Android only installs an update over an APK signed with the same key, so create it once and keep a backup somewhere safe: if it is lost, every user has to uninstall to update.

```sh
keytool -genkeypair -v -keystore hat-trick-release.keystore -alias hat-trick \
  -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 hat-trick-release.keystore   # macOS: base64 -i hat-trick-release.keystore
```

Then add four repository secrets (Settings > Secrets and variables > Actions):

| Secret                      | Value                                                                               |
| --------------------------- | ----------------------------------------------------------------------------------- |
| `ANDROID_KEYSTORE_BASE64`   | the base64 output above                                                             |
| `ANDROID_KEYSTORE_PASSWORD` | the keystore password                                                               |
| `ANDROID_KEY_ALIAS`         | `hat-trick`                                                                         |
| `ANDROID_KEY_PASSWORD`      | the key password (the same as the keystore password unless you set a different one) |

Never commit the keystore (`*.keystore` is in `.gitignore`). Releases are created as drafts and published only after the signed APK is attached. If the secrets are missing or the build fails, the release stays an unpublished draft (visible only to maintainers) and the workflow says why.

## License

[MIT](LICENSE). The bundled Barlow Semi Condensed font is under the [SIL Open Font License 1.1](https://openfontlicense.org).
