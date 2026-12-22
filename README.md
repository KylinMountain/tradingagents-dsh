# TradingAgents for DeepSeek Harness

**An A-share research desk inside DeepSeek Harness.**
Name a stock in plain Chinese. A team of agents reads the evidence, argues both sides, and hands back what the evidence establishes, the case for and the case against. Every point is traced to its source and checked by an independent reviewer. The study calls no direction: what to make of it is yours.

[![CI](https://github.com/KylinMountain/tradingagents-dsh/actions/workflows/ci.yml/badge.svg)](https://github.com/KylinMountain/tradingagents-dsh/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/tradingagents-dsh)](https://www.npmjs.com/package/tradingagents-dsh)

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/study-report.png">
  <img src="docs/images/demo.gif" alt="The TradingAgents panel in DeepSeek Harness: a finished study with its price chart and report, one analyst's claims with their evidence, the team graph, the concept boards of the day and one board's members, the watchlist with what is new since each stock's last study, and the daily briefing." width="860">
</picture>

*Real studies on market data to 2026-12-21. They show what a study looks like, not a view on any stock.*

[What you get](#what-you-get) · [How a study runs](#how-a-study-runs) · [Install](#install) · [Data and plans](#data-and-plans) · [Documentation](#documentation)

---

## What you get

The plugin adds a **TradingAgents** entry to the DSH sidebar, with five pages: **研究**, **自选股**, **板块**, **今日资讯** and **历史研究**.

<table>
  <tr>
    <td width="50%"><a href="docs/images/study-report.png"><img src="docs/images/study-report.png" alt="A research report: the summary, then the points in favour and the points against side by side."></a></td>
    <td width="50%"><a href="docs/images/team-evidence.png"><img src="docs/images/team-evidence.png" alt="The reviewer's verdict with the evidence behind each claim, and one analyst's own report open beside it."></a></td>
  </tr>
  <tr>
    <td align="center"><b>The report</b>: summary, then both sides</td>
    <td align="center"><b>The evidence</b>: every claim and where it comes from</td>
  </tr>
  <tr>
    <td><a href="docs/images/boards.png"><img src="docs/images/boards.png" alt="The concept boards of the day, ranked by how their members moved."></a></td>
    <td><a href="docs/images/watchlist.png"><img src="docs/images/watchlist.png" alt="The watchlist, listing the news and announcements published since each stock's last study."></a></td>
  </tr>
  <tr>
    <td align="center"><b>板块</b>: where the market moved</td>
    <td align="center"><b>自选股</b>: what is new since the last study</td>
  </tr>
</table>

### Ask, and a team studies the stock

- **Plain language.** “分析一下贵州茅台，重点看现金流”. A name or a code both work, and so does a date: “截至 2026-12-18”.
- **A team you can watch.** Up to seven analysts (market, news, fundamentals, money flow, volume and price by default; sentiment and macro in **设置**), a researcher for each side, a research director and an independent reviewer. Each is its own DSH agent. The team graph shows who is working, a line of what the current seat is writing, and who has handed off to whom.
- **As deep as you need.** **标准** (the default) runs the whole team. **快速** is the research director alone: one model call, no review, and the report says so.
- **Follow-up questions.** Ask about a finished study in the same conversation. Ask whether to buy, and it lays out both sides again and leaves the call to you.

### A report that shows its work

- **Both sides, side by side.** A summary of what the evidence establishes, then 有利的论据 next to 不利的论据和风险, then the reviewer's verdict.
- **Every claim cites its evidence.** Open any seat to read its report and the evidence under each claim. **本次用到的资料** lists everything the study read.
- **Figures are checked.** The plugin compares each number in a report with the evidence cited for it and marks the ones it cannot find, in place.
- **Missing data is named, not guessed.** If a kind of evidence could not be fetched (company announcements, say), the study says so and the analysts are told.
- **Pinned.** A study fixes its evidence when it starts. Later data never rewrites a finished report; **历史研究** reopens any of them. Copy a report or download it as Markdown.

### Around the study

- **板块.** Every concept board of the day (同花顺概念 where the service holds them, industries otherwise), ranked by how its members moved over 20 sessions, 5 sessions or the day, with the net 主力 flow. Open a board for its members; start a study or add one to 自选股 from there.
- **自选股.** Keep up to 30 stocks. **检查变化** lists the results, announcements and news published since each stock's last study and how far the price has moved, so you can tell which are worth studying again. It never starts a study by itself.
- **今日资讯.** A factual briefing of the day's market news, prepared four times a day.

### Research only

A study sums up evidence. It calls no stock bullish or bearish, forecasts no price, and places no order: no price targets, no position sizes, no brokerage connection. The boards and the briefing are statistics and news of what already happened, not a list of what to buy. Nothing here is investment advice.

## How a study runs

<p align="center">
  <img src="docs/images/how-it-works.png" alt="The TradingAgents panel sends a question to the plugin host in DSH. The conversation agent decides whether it is a new study. The host fetches evidence once from TradingAgents Cloud and drives the study team, whose seats claim tasks on the DSH Team board and call your DSH model. Checked results are written to the research receipt." width="860">
</p>

1. **You ask** in the TradingAgents panel. A conversation agent decides whether you want a new study or an answer about an earlier one, and queues new studies.
2. **Evidence is fetched once** from TradingAgents Cloud when the study starts: daily bars, valuation, money flow, reported results, announcements and news, what the whole market did that day, and how the stock stands inside each concept board it belongs to.
3. **The plugin runs the team.** In a standard study the analysts work at the same time, then the researcher for each side (one round by default, two in **设置**), then the research director, then the reviewer. Each seat is a fresh DSH child agent that sees only the evidence and the earlier results it may use, and works on DSH's own Team board, so every step is a task you can inspect.
4. **Nothing counts until it is checked.** A seat must return its report together with the claims it rests on, each citing real evidence. A seat that returns nothing usable is asked once more in a fresh agent; after that the study stops instead of inventing a result. The reviewer can pass the summary, send it back once, or reject it.
5. **The report** appears when the summary and its review have both been accepted, and is stored as a receipt on your computer.

Your DSH model does the thinking. The plugin uses the model DSH is already set to and adds no model settings or keys of its own. A standard study with five analysts and one debate round takes nine model calls.

## Install

You need DeepSeek Harness 0.3 (tested with 0.3.0-rc.2), the desktop app or DSH Web, with a model already working in it.

### 1. Add the plugin

**In the desktop app:** open **插件** in the sidebar, choose **添加插件**, enter `tradingagents-dsh`, choose **安装**, then **立即启用**.

**From a terminal** (quit the desktop app first):

```sh
dsh plugin --profile desktop add tradingagents-dsh
```

For DSH Web, use `--profile web`.

### 2. Let it run studies

The panel opens straight away, but it starts no study until DSH's own configuration says where studies are kept and which model they may use. Add one row to the profile's patch file, `~/.dsh/profiles/desktop/cordis.patch.yml` (`profiles/web` for DSH Web), and restart DSH:

```yaml
- id: tradingagents-terminal
  config:
    receiptDirectory: /Users/you/TradingAgents/receipts   # finished studies and the conversation
    workspaceRoot: /Users/you/TradingAgents/workspace     # where the research agents work
    allowedProvider: deepseek-official                    # the provider DSH is set to
    allowedModel: deepseek-flash                          # the model DSH is set to
    credentialRef: DEEPSEEK_API_KEY                       # the name of that provider's credential in DSH
```

- Both paths are absolute. Keep `receiptDirectory` outside `workspaceRoot`.
- `allowedProvider` and `allowedModel` must match the model DSH is set to; the `agent-default-model` row of the same file shows both. If you switch DSH to another model, change them here too: the plugin runs on that one route and declines every other.
- `credentialRef` is the credential's name, never its value.

[docs/setup.md](docs/setup.md) covers the other settings, none of which is needed to start.

### 3. Ask

Open **TradingAgents** in the sidebar and type a stock: “分析一下宁德时代”.

### Updating

- **Update:** remove the plugin and add it again. Your studies stay in `receiptDirectory`.
- **A mirror that lags:** a registry mirror can take a while to carry a new version. The package attached to each [GitHub release](https://github.com/KylinMountain/tradingagents-dsh/releases) is the same one, with its SHA-256:

  ```sh
  dsh plugin --profile desktop add https://github.com/KylinMountain/tradingagents-dsh/releases/latest/download/tradingagents-dsh.tgz
  ```

<details>
<summary>Build from source</summary>

Use **Node 24**:

```sh
npm ci --ignore-scripts
npm run build
npm test
npm pack --offline --ignore-scripts
dsh plugin --profile desktop add file:./tradingagents-dsh-0.1.0.tgz
```

[docs/setup.md](docs/setup.md#build-and-try-locally) shows how to try a build in a disposable profile without touching your own.

</details>

## Data and plans

Market data comes from **TradingAgents Cloud**, a data service that follows Tushare's fields and units. There is nothing to install and no data account to open.

- **Free without signing in.** Each computer gets a small daily quota, counted per stock per day. **设置 → 数据服务** shows what is left today.
- **Paid plans** are bought on the service's page (Alipay) and belong to an email account. Use **登录 / 恢复购买** with an emailed code to bring a plan to this computer, a new one, or a reinstalled plugin. The plugin never handles payment details.
- **Cached locally.** Daily bars are kept per stock on your computer; only missing closed days are fetched again.
- **Honest limits.** A spent quota or an expired sign-in stops a study and says why. If only part of the evidence is missing, the study runs and names what it went without.

**What leaves your computer.** Requests to the data service carry the stock code, the dates and a random id for this computer, plus your plan's key if you signed in; signing in sends your email address. Your questions and the reports are not sent to it; they go only to the model DSH is set to, and the finished studies stay in `receiptDirectory`.

## Documentation

| | |
| --- | --- |
| [docs/setup.md](docs/setup.md) | Every setting, how conversations and studies work, and trying a build locally |
| [docs/research-roles.md](docs/research-roles.md) | How the research seats are run as DSH agents |
| [docs/architecture](docs/architecture) | Interactive diagrams of the plugin and the data service (HTML, open in a browser) and their sources |
| [docs/releasing.md](docs/releasing.md) | Tagging, CI and npm releases |

## Credits and license

Based on [TradingAgents-AShare](https://github.com/KylinMountain/TradingAgents-AShare/tree/b212fc12d66a72fbbc3a51ee0ae6b6a42ead8345). [License](LICENSE) · [Icon notices](docs/licenses/LUCIDE-LICENSE.txt)
