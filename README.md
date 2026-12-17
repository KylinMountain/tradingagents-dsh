# TradingAgents DSH

Ask an A-share research question, follow the native agent team, and inspect the evidence behind its conclusions, all inside DeepSeek Harness Web.

![TradingAgents inside DeepSeek Harness Web, with the research conversation, four workflow stages, and an analyst detail panel](docs/images/dsh-web-research.png)

*Actual DSH Web interface, shown with synthetic evidence and deterministic test replies.*

[Build and try it](#build-and-try-it) · [Prepare local data](integrations/dsh/trading-terminal/README.md#data-management) · [Configure research](integrations/dsh/trading-terminal/README.md#authenticated-research-runs)

## How it works

**Start with evidence.** Import an authorized JSON snapshot or sync a configured local source, then check what it covers.

**Follow the team.** Track analysis, bull/bear debate, Trader proposal, and risk review, and open completed stages to see what each agent published.

**Read the result.** Review the research synthesis, independent risk decision, and supporting evidence summaries in the same conversation.

## Build and try it

No release is published. Build the plugin with Node 24, then add the tarball to a fresh DSH Web profile:

```sh
npm ci --ignore-scripts
npm run build
npm pack --offline --ignore-scripts \
  --workspace @tradingagents/dsh-terminal
```

Follow the [local setup guide](integrations/dsh/trading-terminal/README.md#build-and-try-locally) to load the tarball and open **TradingAgents** in the DSH sidebar. You can verify the panel without model credentials. Running research requires authorized local evidence and the model route already configured in DSH.

Tested with **DSH Web 0.3.0-rc.2**. Desktop installation, live market data, and external model output were not verified in the packaged test. The plugin does not connect directly to market-data vendors, run scheduled collection, or place orders.

## Source and license

Extracted from [TradingAgents-AShare at `b212fc12`](https://github.com/KylinMountain/TradingAgents-AShare/tree/b212fc12d66a72fbbc3a51ee0ae6b6a42ead8345). The original Python runtime, frontend, API, and scheduler are not required. See the [original license terms](LICENSE) and [Lucide notices](integrations/dsh/trading-terminal/LUCIDE-LICENSE.txt).
