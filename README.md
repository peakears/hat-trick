# Hat Trick

[![Latest release](https://img.shields.io/github/v/release/peakears/hat-trick)](https://github.com/peakears/hat-trick/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/peakears/hat-trick/total)](https://github.com/peakears/hat-trick/releases)
[![CI](https://github.com/peakears/hat-trick/actions/workflows/ci.yml/badge.svg)](https://github.com/peakears/hat-trick/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/github/license/peakears/hat-trick)](LICENSE)
[![Android 7.0+](https://img.shields.io/badge/Android-7.0%2B-3DDC84?logo=android&logoColor=white)](#install)

A clean, open-source sports scores app for Android: the NHL, the PWHL, the NBA, the NFL and golf's PGA Tour, LPGA Tour and DP World Tour, with news from each league's outlets, and more leagues later.

Everything runs on your device: the app talks to public sports APIs directly (the NHL's and ESPN's), with no backend server to host.

<p align="center">
  <img src="docs/screenshots/scores.png" width="200" alt="Scores: your teams first, then live NHL games with each period's score, the top performer and the TV channel">
  <img src="docs/screenshots/game-page.png" width="200" alt="A live NHL game page: the score, clock, shots, arena, TV channel, each period's score and the play-by-play">
  <img src="docs/screenshots/standings.png" width="200" alt="NBA standings by division, with games played, wins, losses, win percentage, games behind and streak">
  <img src="docs/screenshots/leaders.png" width="200" alt="NFL stat leaders: passing yards and passing touchdowns, the leader shown large and the rest with bars">
</p>

## Why Hat Trick?

I love sports, and I'm a developer learning to build software with agentic AI tools. The scores apps I use do the job, but they come with tracking, ads and little say over how they look or work. Hat Trick is my take on the same idea without those: a scores app that is free, open source and yours to set up the way you like. It has been a lot of fun to build something real from free public APIs, with no backend of its own.

## Features

Every league (NHL, PWHL, NBA, NFL and the golf tours, where the data has it):

- **Scores** for any day, with live clocks, each period's score and the top performer so far
- **Game pages** with the score by period and a box score
- **Standings** by division, conference or league, with playoff spots marked
- **Stat leaders** in each league's own categories
- **Team pages** with the next game, record, recent results and season stats
- **Player pages** with this season, the last five games and career stats
- **All leagues on one Scores screen**, or one at a time
- **One league picker** at the top of every tab, with each league's games today; hide or reorder leagues in Settings
- **Favourite teams** (and golfers), shown first on Scores and marked in Standings
- **News** from six outlets per league (NHL, NBA, NFL), one row per story, with a photo on the big ones, and a News card on team pages
- **Game start reminders** before your teams' games and your golfers' tee times, even with the app closed
- **Live scores in a notification** while your teams or golfers play, with scoring alerts
- **Spoiler shield** that hides scores until you tap Show, for games you watch on delay
- **Quiet hours** with no reminders or alerts overnight
- **Your look:** light, dark or pure black, six accent colours, logos on or off, 12- or 24-hour time
- **Update notice** that downloads a new release and opens Android's installer for you

By league:

- **NHL:** probable goalies on upcoming games, three stars, goal-by-goal (with the scorer's photo) and penalty summaries, shots on goal by period, team stats as bars in each team's colour (shots, faceoffs, hits and more), shootouts round by round, play-by-play, recap and condensed game videos, TV channels (Canada or US), special games like the Winter Classic, the wild card race and a player spotlight
- **NBA:** play-in bands in the standings, and starters and bench in the box score
- **NFL:** down and distance with the red zone marked, every score with the scorer's photo and the score after it, and passing, rushing, receiving, defence and kicking tables
- **PWHL:** scores with each period and shootouts, standings by conference, and team pages with their recent and upcoming games (no game pages, players or leaders: ESPN has none for it)
- **Golf (PGA Tour, LPGA Tour, DP World Tour):** the week's tournaments on Scores, full leaderboards with the cut, hole-by-hole scorecards and player pages; the FedEx Cup and stat leaders for the PGA Tour

## Install

Hat Trick is for Android phones running Android 7.0 or newer (tested on Android 17; older versions should work but are not checked). There is no iOS version.

Each [release](https://github.com/peakears/hat-trick/releases) has an APK attached (`hat-trick-vX.Y.Z.apk`).

1. On your Android phone, open the latest release and download the `.apk`.
2. Open the downloaded file. Android asks you to allow installs from that app (your browser or Files): allow it, then tap **Install**.
3. To update, install the newer APK the same way. It replaces the old version and keeps your data. The app shows a notice when a newer release is available, and can install it for you (Android asks once to allow installs from Hat Trick).

Android may warn that the app is from an unknown developer, because it is not from the Play Store. That is expected for a sideloaded app.

**Play Protect.** Google Play Protect may stop the install with "Blocked by Play Protect" or "App not scanned". That is also expected for an app that is not from the Play Store. Tap **More details**, then **Install anyway** (or **Scan app** first, if it offers that, then **Install anyway**). The wording differs a little between phones.

**Updates with Obtainium.** If you use [Obtainium](https://obtainium.imranr.dev/), it can install the releases and tell you when a new one is out. In Obtainium choose **Add App**, paste `https://github.com/peakears/hat-trick` as the source, and tap **Add**, then **Install**. Obtainium installs the same signed APK as the steps above, so it updates the app in place and keeps your data.

## Privacy

```mermaid
flowchart TB
    subgraph phone["📱 Your phone: everything runs here"]
        direction LR
        app["<b>Hat Trick</b><br/>scores, standings, leaders, news,<br/>game, team and player pages"]
        cache[("Cache and settings")]
        notify["Reminders and<br/>live score notification"]
        cache <--> app --> notify
    end

    phone -- "scores and stats" --> nhl["<b>NHL public API</b><br/>NHL data, logos, photos"]
    phone -- "scores and stats" --> espn["<b>ESPN public API</b><br/>NBA, NFL, PWHL and golf data,<br/>NHL probable goalies, logos, photos"]
    phone -- "headlines, photos" --> news["<b>News outlets' public feeds</b><br/>only while News or a<br/>team page is open"]
    phone -. "update check,<br/>once a day at most" .-> gh["<b>GitHub Releases</b><br/>new versions of the app"]

    classDef ext fill:#1f6feb22,stroke:#1f6feb,stroke-width:1.5px
    classDef box stroke-width:1.5px
    class nhl,espn,news,gh ext
    class app,cache,notify box
    style phone fill:#2ea04318,stroke:#2ea043,stroke-width:1.5px
```

No account, no ads, no analytics and no tracking. Your settings, favourite teams and players, cached scores and the diagnostics log stay on your phone (the log leaves it only if you share it).

The app connects to only these places:

- **The NHL's public API** and image server, for NHL data, logos and photos.
- **ESPN's public API** and image server, for NBA, NFL, PWHL and golf data, logos and photos, and only when you use those leagues (open them, or follow one of their teams or players). For the NHL, only its scoreboard, for the probable goalies, while Scores shows a day with games still to start or an upcoming game's page is open.
- **The news outlets' public feeds** listed in the app (Daily Faceoff, ESPN, Sportsnet, Yahoo Sports and others), and the photos they link to, only while News or a team page is open. The app reads headlines, links and times only; tapping a story opens it on the outlet's own site in a browser tab.
- **GitHub**, at most once a day, to see whether a newer release exists (you can turn this off in Settings). An update is downloaded only when you tap Update, only from this project's GitHub releases, and Android's installer accepts it only if it is signed with the same release key.

Game start reminders are local notifications scheduled on the phone, and live scores are checked by the app itself. Your TV channel country comes from the phone's region setting, with no location permission. Videos are not played in the app: tapping one opens nhl.com's own page in a browser tab.

## FAQ

**Why isn't it on the Play Store?**
Hat Trick is a free personal project, so for now it is shared as an APK on [GitHub Releases](https://github.com/peakears/hat-trick/releases) rather than through an app store.

**Is it safe to install an APK from GitHub?**
All the code is in this repository, and every release APK is built from it by GitHub Actions, not on someone's computer. Releases are signed with one key, so Android installs an update only if it comes from the same signer. The "unknown app" warning is normal for any app from outside the Play Store.

**Why are some features only for the NHL?**
The NHL's public API includes videos, play-by-play, three stars and TV listings. The PWHL, NBA, NFL and golf tours come from ESPN's public API and are newer in the app, so some of these may come to them later.

**Will there be an iOS version?**
Not planned. The app is built with Expo, so an iOS build is possible in principle, but it is only built and tested for Android.

**Can you add my league?**
More leagues are planned ([#8](https://github.com/peakears/hat-trick/issues/8)). To add one yourself, see [Adding a league](CONTRIBUTING.md#adding-a-league).

**Why does the live score notification stay in my notification shade?**
Live scores keep checking while the app is closed, and Android requires an app doing that to show an ongoing notification. It goes away once your teams' games and your golfers' rounds are over, or when you tap Stop.

**Are scores delayed?**
A little. The app asks for new data rather than having it pushed (there is no server): open screens refresh live games about every 20 seconds and the live score notification about every 30, on top of any delay in the league's own data.

**The PWHL, NBA, NFL or golf won't load, or NHL probable goalies are missing. Why?**
Those come from ESPN's public API, which refuses requests from some VPN servers (Settings › About › Diagnostics then shows "NBA API returned 403", or "ESPN NHL API" for the goalies). Turn the VPN off for the app, or switch to another server, then pull down to refresh. The rest of the NHL comes from the NHL's own API and is not affected.

**Something isn't working. How do I report it?**
In the app, open Settings (the gear at the top right), then **About › Report a problem** opens a new GitHub issue with your app version filled in (you need a GitHub account). If scores or pages fail to load or look wrong, use **Report a problem** in **Settings › About › Diagnostics** instead: it also adds the problems the app had loading data to the issue. Nothing in that log leaves your phone unless you report or share it. You can also [open an issue](https://github.com/peakears/hat-trick/issues/new) directly.

## Roadmap

What each version added is on the [Releases page](https://github.com/peakears/hat-trick/releases) and in [CHANGELOG.md](CHANGELOG.md).

Planned (each links to its issue):

- [French translation](https://github.com/peakears/hat-trick/issues/86), with French team, city and arena names from the NHL API
- [Betting odds](https://github.com/peakears/hat-trick/issues/7), if a usable source exists (off by default)
- [More customization](https://github.com/peakears/hat-trick/issues/53) in Settings (colours, what each game card shows)
- [Alternate app icons](https://github.com/peakears/hat-trick/issues/9), picked in Settings
- [More leagues](https://github.com/peakears/hat-trick/issues/8)
- [Settings › News](https://github.com/peakears/hat-trick/issues/197): switch news sources on or off
- [Team sites](https://github.com/peakears/hat-trick/issues/198) in News for more teams, including the NBA and NFL

## Support

Hat Trick is free, with no paid features. If you enjoy it, you can [buy me a coffee on Ko-fi](https://ko-fi.com/peakears).

[![Support me on Ko-fi](https://img.shields.io/badge/Ko--fi-buy%20me%20a%20coffee-FF5E5B?logo=ko-fi&logoColor=white)](https://ko-fi.com/peakears)

## Disclaimer

This project is not affiliated with, endorsed by, or connected to the National Hockey League, the Professional Women's Hockey League, the National Basketball Association, the National Football League, the PGA Tour, the LPGA, the DP World Tour, ESPN or any team. NHL, PWHL, NBA, NFL, PGA Tour, LPGA, DP World Tour and team names and logos are trademarks of their respective owners, and player photos belong to the NHL, the NBA, the NFL or ESPN. News headlines and photos belong to the outlets that publish them. The app uses unofficial public APIs (`api-web.nhle.com` and ESPN's) that may change or stop working without notice. The repository contains no league logos, player photos, news photos or other trademarked assets; these images are loaded from the API or the outlet at runtime.

This is a free, non-commercial project for personal use.

## Contributing

Building the app, how the code is laid out, commits, adding a league and release signing are in [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). The bundled Barlow Semi Condensed font is under the [SIL Open Font License 1.1](https://openfontlicense.org).
