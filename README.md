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

Use **Node 24** and a local DSH installation. Tested with **DSH Web 0.3.0-rc.2**.

```sh
npm ci --ignore-scripts
npm run build
npm pack --offline --ignore-scripts
```

[Load the tarball in a disposable DSH Web profile](docs/setup.md#build-and-try-locally), then open **TradingAgents** from the sidebar. You can verify the panel without model credentials. Research uses your existing authorized DSH model route and evidence gathered on demand; there is no separate service or model selector to configure.

## Where the data comes from

| Data | How it works |
| --- | --- |
| **Research evidence** | Gathered from the TradingAgents cloud data service when a study starts: a price summary from the daily bars, reported results, recent announcements and news. A kind that cannot be fetched is named in the study. An imported JSON packet or configured local file for the same stock and date takes precedence. |
| **Daily price bars** | From the same service, read on demand through a local per-stock cache: cached days are reused and only missing closed days are fetched. Nothing to install. A free daily quota works without signing in; a paid plan, bought on the service's page and tied to an email sign-in, raises it. This is not a live feed. |
| **Cloud contract** | The service follows Tushare's fields and units. Its full API, quota rules and Alipay payment flow are in [docs/cloud-api.md](docs/cloud-api.md). The service is not live yet. |

TradingAgents does research only. It does not place orders. Conclusions are given as 偏多, 中性 or 偏空 with their basis and risks; reports are for reference only and are not investment advice.

Based on [TradingAgents-AShare](https://github.com/KylinMountain/TradingAgents-AShare/tree/b212fc12d66a72fbbc3a51ee0ae6b6a42ead8345). [License](LICENSE) · [Icon notices](docs/licenses/LUCIDE-LICENSE.txt)

## Install

The plugin is on npm as `tradingagents-dsh`. DSH installs plugins through pnpm:

```sh
dsh plugin --profile web add tradingagents-dsh
```

Each GitHub Release also has the npm tarball, `tradingagents-dsh-<version>.tgz`, and its `.sha256`, which installs the same way by its address:

```sh
dsh plugin --profile web add https://github.com/KylinMountain/tradingagents-dsh/releases/download/v0.1.0/tradingagents-dsh-0.1.0.tgz
```

DSH finds a plugin by being added to the profile like this, not by a GitHub topic or npm keyword. The `keywords` in `package.json` (`dsh`, `dsh-plugin`, `deepseek-harness`) only help people find it on npm and in community lists.

## Releasing

CI (`.github/workflows/ci.yml`) builds, tests and checks the package on every push and pull request. Releases come from tags (`.github/workflows/release.yml`):

1. The tag sets the version of the package; `package.json` is updated in the build, so nothing needs committing first.
2. Tag a commit on `main`, either way:
   - push the tag: `git tag v0.2.0 && git push origin v0.2.0`;
   - or, without a computer, on GitHub's **Releases → Draft a new release**, type the new tag `v0.2.0`, target `main`, and press **Publish release**.
3. The release workflow checks that the tag reads `v` and a version (`v0.2.0`, `v0.2.0-rc.1`), sets that version, runs the build, tests and package check, packs the tarball, and attaches the tarball and its SHA-256 to the release (it creates the release when the tag was pushed without one). A version with a suffix such as `0.2.0-rc.1` becomes a pre-release when the workflow creates it.
4. To rebuild a release whose tag was made before a fix to the workflow, run **Actions → Release → Run workflow** with that tag.
5. Publishing to npm needs the repository secret `NPM_TOKEN` (an npm automation or granular access token that can publish `tradingagents-dsh`). With it, each release also publishes its version to npm with provenance (a version with a suffix goes to the `next` tag); without it that step is skipped.
