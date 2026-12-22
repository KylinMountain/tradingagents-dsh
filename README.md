# TradingAgents for DeepSeek Harness

**An A-share research desk that lives in your DSH Web sidebar.**
Name a stock in plain language. A team of agents reads the evidence, argues both sides, and hands back the case for and the case against, each point traced to its evidence and checked by an independent seat. It concludes no direction: what to make of it is yours. Pick how much of the team to use: one seat for a quick look, or the whole desk.

[![CI](https://github.com/KylinMountain/tradingagents-dsh/actions/workflows/ci.yml/badge.svg)](https://github.com/KylinMountain/tradingagents-dsh/actions/workflows/ci.yml)

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/dsh-web-research.png">
  <img src="docs/images/dsh-web-demo.gif" alt="A completed TradingAgents study in DSH Web: open the analyst roster, trace an individual result to its evidence, and return to the report." width="790">
</picture>

*A completed study in DSH Web (synthetic data). [Still image](docs/images/dsh-web-research.png).*

[Install](#install) · [How it works](#how-it-works) · [Data and plans](#data-and-plans) · [Setup guide](docs/setup.md) · [Research roles](docs/research-roles.md)

---

## What you get

| | |
| --- | --- |
| 💬 **Just ask** | “分析一下贵州茅台，重点看现金流”. Names, codes and follow-up questions all work in one conversation. |
| 🧑‍🤝‍🧑 **A real team, visible** | Up to seven analysts, a bull/bear debate, a research director and a review, each running as its own DSH agent. Watch who is working and open any seat’s result. |
| ⏱️ **As deep as you need** | **快速**: the research director alone reads the evidence. **标准** (default): analysts, a researcher for each side, the director, one reviewer. |
| 🧾 **Evidence you can trace** | Every claim points back to the evidence it used, and a figure that evidence does not state is marked. A study pins its evidence when it starts, so later updates never rewrite a finished report. |
| 👀 **Watch what you follow** | Keep a list of stocks under **自选股**. One click checks what was published since each stock's last study (reports, announcements, news) and how far the price has moved, so you know which ones are worth studying again. |
| 🧭 **See where the market is moving** | **板块** lists every concept board of the day (同花顺概念 when the service holds them, industries otherwise) by how its members moved over 20 and 5 sessions and that day, with the 主力 net. Open a board for its members, then start a study or add one to 自选股. Statistics of what happened, not a list of what to buy. |
| 🛡️ **Research only** | A study sums up what the evidence establishes, the points in favour, and the points against with the risks. It calls no stock bullish or bearish and forecasts no price. No orders, no price targets, no position sizes. Not investment advice. |

## How it works

<p align="center">
  <img src="docs/images/how-it-works.png" alt="The TradingAgents panel sends a question to the plugin host in DSH. The conversation agent queues a study; the host fetches evidence once from TradingAgents Cloud and starts a coordinator, which spawns one research seat at a time. Seats claim tasks on the DSH Team board and call your DSH model; validated products are written to the research receipt." width="860">
</p>

1. **You ask** in the TradingAgents panel. A conversation agent decides whether you want a new study or an answer about an earlier one, and queues new studies.
2. **Evidence is fetched once** from TradingAgents Cloud when the study starts: daily bars, valuation, money flow, what the market and the concepts (or the industry) the stock belongs to did, where money went among them and where the stock stands inside each, reported results and news summaries. Anything that cannot be fetched is named in the study instead of being guessed.
3. **The plugin runs the team.** In a standard study the analysts start together (five by default, all seven in **设置**), then the bull and the bear write side by side (one round by default, two in **设置**), then the research director sums the research up and a reviewer checks it. A quick study is the research director alone. Each seat is a fresh DSH child agent that sees only the evidence and earlier results it may use, and works on DSH’s native Team board, so every step is a task you can inspect.
4. **Nothing counts until it is checked.** Each seat must return a structured result: its report, and the claims it rests on, each citing real evidence. The plugin then compares every figure with the evidence cited for it and marks the ones it cannot find. A seat that returns nothing usable is asked once more in a fresh child; otherwise the study stops rather than inventing a result.
5. **The report** appears when the summary and its review have both been accepted, and is stored as a receipt you can reopen. A quick study has no review, and its report says so.

Your DSH model does the thinking: the plugin uses the model route DSH is already configured with and adds no model settings of its own. A full picture, including the cloud service’s internals, is the interactive [architecture diagram](docs/architecture/tradingagents-architecture.html) (download it and open it in a browser).

## Install

Requires DeepSeek Harness Web (tested with **0.3.0-rc.2**). The plugin is on npm as [`tradingagents-dsh`](https://www.npmjs.com/package/tradingagents-dsh):

```sh
dsh plugin --profile web add tradingagents-dsh
```

Then open **TradingAgents** in the DSH sidebar.

Each [GitHub Release](https://github.com/KylinMountain/tradingagents-dsh/releases) carries the same package as a file, `tradingagents-dsh-<version>.tgz` with its SHA-256, and as `tradingagents-dsh.tgz`, a name that does not change. To install the latest release from GitHub:

```sh
dsh plugin --profile web add https://github.com/KylinMountain/tradingagents-dsh/releases/latest/download/tradingagents-dsh.tgz
```

<details>
<summary>Build from source</summary>

Use **Node 24**:

```sh
npm ci --ignore-scripts
npm run build
npm test
npm pack --offline --ignore-scripts
dsh plugin --profile web add file:./tradingagents-dsh-0.1.0.tgz
```

See [docs/setup.md](docs/setup.md#build-and-try-locally) for trying it in a disposable profile and for the operator settings (`receiptDirectory`, `allowedProvider`, `allowedModel`, `credentialRef`, `cloudUrl`).

</details>

## Data and plans

Market data comes from the **TradingAgents Cloud** data service, which follows Tushare’s fields and units. Nothing to install and no data account needed.

- **Free without signing in.** Each computer gets a small daily quota, counted per stock per day.
- **Paid plans** are bought on the service’s page (Alipay) and belong to an email account. In **设置 → 数据服务**, use **登录 / 恢复购买** with an emailed code to bring the plan to this computer; the key is kept privately and never shown.
- **Cached locally.** Daily bars are kept per stock; only missing closed days are fetched.
- **Honest gaps.** A spent quota or expired sign-in stops a study with that reason. If only part of the evidence is missing, the study runs and says what is missing.

The plugin connects to the service at `https://ta.xiruistar.cn` unless an operator sets `cloudUrl` (see [docs/setup.md](docs/setup.md#data-management)); the service itself is maintained separately.

## Documentation

| | |
| --- | --- |
| [docs/setup.md](docs/setup.md) | Local setup, operator configuration, conversations and research runs |
| [docs/research-roles.md](docs/research-roles.md) | The research seats and what each one reads |
| [docs/architecture](docs/architecture) | Interactive architecture diagrams (HTML, open in a browser) and their sources |
| [docs/releasing.md](docs/releasing.md) | Tagging, CI and npm releases |

## Credits and license

Based on [TradingAgents-AShare](https://github.com/KylinMountain/TradingAgents-AShare/tree/b212fc12d66a72fbbc3a51ee0ae6b6a42ead8345). [License](LICENSE) · [Icon notices](docs/licenses/LUCIDE-LICENSE.txt)
