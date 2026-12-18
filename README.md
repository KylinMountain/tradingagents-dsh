# TradingAgents DSH

**An A-share research desk inside DeepSeek Harness Web.**

Ask in plain language and follow DSH’s native agent teams from evidence to a reviewed report. Keep asking in the same conversation while another study runs; new studies join the queue.

*DSH Web recording of a completed synthetic study. [View the still image](docs/images/dsh-web-research.png).*

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/dsh-web-research.png">
  <img src="docs/images/dsh-web-demo.gif" alt="A completed TradingAgents study in DSH Web: open the analyst roster, trace an individual result to its evidence, and return to the report." width="790">
</picture>

[Try from source](#try-from-source) · [Configure research](docs/setup.md#one-conversation-separate-research-runs) · [Connect data](docs/setup.md#data-management) · [Research roles](docs/research-roles.md)

## One conversation, a team behind it

- **Ask or follow up.** Replies stream in place. Open evidence from a published report without stopping the team’s current study.
- **See which stage is working.** Analysis, bull/bear debate, proposal and risk review use DSH’s native Team board. The final report appears once the results have been checked.
- **Keep the dates straight.** New studies default to today in Shanghai. The chart shows its own last available trading day. Without authorized research evidence for the requested stock and date, the plugin explains what’s missing instead of using older data silently.

## Try from source

Use **Node 24** and a local DSH installation. Tested with **DSH Web 0.3.0-rc.2**. There is no published release package yet.

```sh
npm ci --ignore-scripts
npm run build
npm pack --offline --ignore-scripts
```

[Load the tarball in a disposable DSH Web profile](docs/setup.md#build-and-try-locally), then open **TradingAgents** from the sidebar. You can verify the panel without model credentials. Research uses your existing authorized DSH model route and evidence gathered on demand; there is no separate service or model selector to configure.

## Where the data comes from

| Data | How it works |
| --- | --- |
| **Research evidence** | Gathered when a study starts: a price summary from the daily bars, reported results, recent announcements and news, from Eastmoney's public endpoints. A kind that cannot be fetched is named in the study instead of stopping it. An imported JSON packet or configured local file for the same stock and date takes precedence. |
| **Daily price bars** | Work out of the box from Eastmoney's public endpoints, with no Python or account. Read on demand through a local per-symbol cache: cached days are reused and only missing closed days are fetched. An optional daily whole-market sync can warm the cache after the close. This is not a live feed. |
| **Vendor data** | The [source checkout includes export adapters](https://github.com/KylinMountain/tradingagents-dsh/blob/main/providers/README.md) for BaoStock, AKShare and Tushare. BaoStock can be [selected instead of Eastmoney](docs/setup.md#optional-source-baostock) for chart bars. AKShare and Tushare are not live-verified plugin feeds; Tushare needs its own data permission. |

TradingAgents does research only. It does not place orders.

Based on [TradingAgents-AShare](https://github.com/KylinMountain/TradingAgents-AShare/tree/b212fc12d66a72fbbc3a51ee0ae6b6a42ead8345). [License](LICENSE) · [Icon notices](docs/licenses/LUCIDE-LICENSE.txt)
