<p align="center">
  <img src="docs/images/icon.svg" alt="The TradingAgents-AShare icon: a bull's head facing right" width="96">
</p>

<h1 align="center">TradingAgents-AShare for DeepSeek Harness</h1>

<p align="center"><a href="README.md">简体中文</a> | <b>English</b></p>

**An A-share research desk inside DeepSeek Harness.** Name a stock and a team of agents reads the evidence, argues both sides, has the result reviewed, and hands you a report with a source for every point. It calls no direction: that is yours.

[![CI](https://github.com/KylinMountain/tradingagents-dsh/actions/workflows/ci.yml/badge.svg)](https://github.com/KylinMountain/tradingagents-dsh/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/tradingagents-dsh)](https://www.npmjs.com/package/tradingagents-dsh)

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/flow.png">
  <img src="docs/images/flow.webp" alt="A question about 宁德时代 is typed, the evidence arrives chart by chart, the seats of the team work in turn, the report sets the points for and against side by side, and the market, a board's trend and a stock's quote follow." width="860">
</picture>

*A real study recorded, about 5 minutes cut to 25 seconds.*

## Install

You need DeepSeek Harness 0.3 with a model already working in it.

Desktop app: **插件** in the sidebar → **添加插件** → enter `tradingagents-dsh` → **安装** → **立即启用**.

Or quit the app and use a terminal (`--profile web` for DSH Web):

```sh
dsh plugin --profile desktop add tradingagents-dsh
```

Then open **TradingAgents-AShare** in the sidebar and type “分析一下宁德时代”. There is nothing to configure. To update, remove the plugin and add it again; your studies stay.

## What it does

- **研究 (studies):** ask in plain Chinese, and follow up. A study looks at the short term by default; the long term can be added in the settings, and the two are kept apart, each with the points for and against.
- **Ask about the data:** the market, boards and concepts, the day's briefing, the session under way, your watchlist, and one stock's price, valuation, chips and announcements can all be asked about in the conversation, which answers from the figures the pages show. While you wait you see what it is thinking and what it is reading.
- **Sources you can open:** every point links to its evidence, and figures that do not match it are marked.
- **自选股 (watchlist):** the results, announcements and news since each stock's last study. Turn on 收盘后自动检查 and it checks by itself after each trading day's close, and tells you when there are new results, announcements or news.
- **大盘 (the market):** each index over its recent sessions, charts of how many stocks rose and fell, the limit-ups and limit-downs and the turnover session by session, and figures such as the runs of limit-ups; during a session the snapshots are laid over them. Figures only; nothing is called strong or weak.
- **筹码分布 (chips):** a study estimates, from the sessions and their turnover, what the float cost its holders: the average cost, the share in profit and how concentrated it is.
- **板块 (boards):** the day's boards as a heat map or a list, ranked by price moves and money flow. A board opens its own trend over the last 120 sessions with its turnover, and its members.
- **A stock's quote:** in the movers, in a board's members and on the watchlist a stock's name opens a panel beside the page: the price, the last 120 sessions as bars with volume and averages, and the change over 5, 20 and 60 sessions. Looking spends none of the research allowance.
- **盘中异动 (movers):** during a session the market page lists what moved sharply across the whole market within minutes: a fast rise or fall, a burst of turnover, a price limit reached or lost. It can be narrowed to your watchlist, and a watched stock's event is flagged above every page. It says what happened, not what follows.
- **盘中 (the session):** once the data service offers it, indices, the watchlist and the boards show timed quotes. A study made during trading freezes the quote it saw and gives the session a section of its own; one made after the close is a separate study, and both stay.
- **今日资讯 (briefing):** market news four times a day, facts only.

<table align="center">
  <tr>
    <td><a href="docs/images/study-stream.png"><img src="docs/images/study-stream.png" alt="The daily bars and the valuation, with the analyst's reading beside them." width="380"></a></td>
    <td><a href="docs/images/study-report.png"><img src="docs/images/study-report.png" alt="A report: facts with their sources, then the points for and against side by side." width="380"></a></td>
  </tr>
  <tr>
    <td><a href="docs/images/boards.png"><img src="docs/images/boards.png" alt="The boards page, ranked by how members moved." width="380"></a></td>
    <td><a href="docs/images/briefing.png"><img src="docs/images/briefing.png" alt="The evening briefing." width="380"></a></td>
  </tr>
</table>

## How a study runs

An analyst reads the evidence, a bull and a bear researcher write at the same time, a research director sums up, and a reviewer checks it. It runs on the model you set in DSH, five calls a study by default.

<p align="center">
  <img src="docs/images/how-it-works.png" alt="The panel sends a question to the plugin, which fetches evidence from TradingAgents-AShare Cloud, runs the study team on your model, and writes the checked result to the research receipt." width="860">
</p>

## Data and privacy

- **TradingAgents-AShare Cloud** supplies the market data, with a free monthly allowance and no sign-in; signing in with an email raises it, still free. Paid plans cannot be paid for online yet; ask for one in the QQ group 895962111.
- Studies and reports stay on your computer. Your questions go only to the model you set. The data service receives the stock code, the dates, a random device id, the plugin version and the system type, plus your email and plan key if you sign in. It counts users by device id and rough region.
- Once an hour the plugin asks an npm registry whether a newer version is out. The request carries only the package name.

## More

[Setup](docs/setup.md) · [Research roles](docs/research-roles.md) · [Architecture](docs/architecture) · [Releasing](docs/releasing.md)

For research only. Not investment advice, and it places no orders.

Based on [TradingAgents-AShare](https://github.com/KylinMountain/TradingAgents-AShare/tree/b212fc12d66a72fbbc3a51ee0ae6b6a42ead8345). Free for noncommercial use ([PolyForm Noncommercial 1.0.0](LICENSE)); for commercial use, [open an issue](https://github.com/KylinMountain/tradingagents-dsh/issues). Third-party notices are in [PROVENANCE.md](PROVENANCE.md).
