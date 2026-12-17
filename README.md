# TradingAgents DSH

Ask an A-share research question, follow the native agent team, and inspect the evidence behind its conclusions, all inside DeepSeek Harness Web.

![TradingAgents inside DeepSeek Harness Web: choose an analyst, open the evidence, and return to the research report](docs/images/dsh-web-demo.gif)

*Recorded in DSH Web using synthetic data and fixed local replies. [View a still image](docs/images/dsh-web-research.png).*

[Build and try it](#build-and-try-it) · [Prepare local data](docs/setup.md#data-management) · [Configure research](docs/setup.md#authenticated-research-runs)

## How it works

**Start with evidence.** Import an authorized JSON snapshot or sync a configured local source, then check what it covers.

**Keep asking.** Discuss a published result while a new study is running. Request another study to queue it in the same conversation; its progress and report appear under that request.

**Follow the team.** Track analysis, bull/bear debate, Trader proposal, and risk review, and open completed stages to see what each agent published.

**Read the result.** Review the research synthesis, independent risk decision, and supporting evidence summaries in the same conversation.

## Build and try it

No release is published. Build the plugin with Node 24, then add the tarball to a fresh DSH Web profile:

```sh
npm ci --ignore-scripts
npm run build
npm pack --offline --ignore-scripts
```

Follow the [local setup guide](docs/setup.md#build-and-try-locally) to load the tarball and open **TradingAgents** in the DSH sidebar. You can verify the panel without model credentials. Running research requires authorized local evidence and the model route already configured in DSH.

Tested with **DSH Web 0.3.0-rc.2**. Desktop installation, live market data, and external model output were not verified in the packaged test. Use **同步行情** to load every symbol in the newest [authorized local file](docs/setup.md#authorized-market-directory-and-daily-synchronization), manually or on an opt-in daily schedule. This is not a live market feed. The plugin does not place orders.

## Source and license

Extracted from [TradingAgents-AShare at `b212fc12`](https://github.com/KylinMountain/TradingAgents-AShare/tree/b212fc12d66a72fbbc3a51ee0ae6b6a42ead8345). The original Python runtime, frontend, API, and scheduler are not required. See the [original license terms](LICENSE) and [Lucide notices](docs/licenses/LUCIDE-LICENSE.txt).
