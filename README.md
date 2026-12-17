# TradingAgents DSH

An independent China A-shares research terminal for DeepSeek Harness Web. It uses DSH’s native sessions and agent teams and reads locally authorized evidence snapshots. It does not place trades.

This repository was extracted from [TradingAgents-AShare at `b212fc12`](https://github.com/KylinMountain/TradingAgents-AShare/tree/b212fc12d66a72fbbc3a51ee0ae6b6a42ead8345). It does not require the old application’s Python runtime, frontend, database, or scheduler. See [plugin setup and data configuration](integrations/dsh/trading-terminal/README.md) and [license terms](LICENSE).

DSH Web 0.3.0-rc.2 is the tested host. Desktop installation has not been verified. The package does not connect directly to market-data vendors or enable scheduled synchronization. Local data import and synchronization do not start a research run.

## Build from source

From the repository root, use Node 24 and run:

```sh
npm ci
npm test
npm run build
npm run pack:check
```

Then follow the [plugin setup guide](integrations/dsh/trading-terminal/README.md#build-and-try-locally) to package and install in a fresh DSH Web profile.
