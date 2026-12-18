# TradingAgents for DeepSeek Harness Web

A native DSH Web client module. DSH owns the page, navigation, profile and client loader; the TradingAgents module provides the `TradingAgents` sidebar entry and the panel rendered in the host's main slot. This integration is separate from the legacy TradingAgents website and its API.

## Build and try locally

From the repository root. Requirements: Node 24 and an existing local DeepSeek Harness CLI (Web profile). The root npm lockfile supplies esbuild 0.25.12. Use a disposable checkout and a fresh DSH profile directory. No model account, real market data or existing DSH profile is needed to verify the sidebar and the unconfigured refusal path. An actual research run requires the authorized evidence and current DSH model route described below.

```sh
npm ci --ignore-scripts
npm run build
npm run pack:check
bundle_dir="$(mktemp -d)"
npm --cache "$bundle_dir/npm-cache" pack --offline --ignore-scripts --pack-destination "$bundle_dir"
bundle="$bundle_dir/tradingagents-dsh-terminal-0.1.0.tgz"

# Keep the same fresh home for add and launch. Do not point this at a real profile.
test_home="$(mktemp -d)"
export HOME="$test_home" DSH_HOME="$test_home" ZDOTDIR="$test_home"
export XDG_CONFIG_HOME="$test_home" XDG_DATA_HOME="$test_home"
dsh plugin --profile web add "file:$bundle" --offline
dsh --profile web --no-open --host 127.0.0.1 --port 0
```

The build produces `bundle/lib/client.js`, the conversation and native Team presets, and the compiled Host domain logic. The host provides React. Open the owner login URL printed by DSH using a fresh browser session. Keep the transient URL private. If DSH shows its first-use model setting, use **关闭** or **稍后配置**, without signing in to a model account or adding a key for the mount test. This does not bypass Web authentication. Select **TradingAgents** and submit only a synthetic test request; an unconfigured Host rejects it without creating a Session. Stop the isolated Host after testing.

## Verification boundary

- `npm test` from the repository root checks the domain, admission/deduplication, accepted role products and client boundaries.
- Installed DSH Web 0.3.0-rc.2 was used in disposable, loopback-only profiles. The real sidebar and authenticated endpoint were exercised; a configured isolated run reached the native Risk Judge with a deterministic local test adapter. This does not test an external model, live market data or investment quality.
- Desktop installation was not exercised. The legacy website, scheduler, and API were not changed. No model credential, evidence file, fixture provider, or local receipt record is distributed in the tarball.

## One conversation, separate research runs

The owner panel sends text to `POST /api/tradingagents/conversation` with a request ID and reads the thread through `GET`. A persistent native DSH session interprets each turn. Its tools can read published research, reply, or queue a new study. It neither runs a research Team inside the chat turn nor uses a stock-name parser to decide intent. Ask a question about published work while a Team is still running. A clear request for another study joins the queue without interrupting the current one.

Foreground replies stream into the same message when DSH reaches the dedicated public answer step. The owner-only stream carries only visible assistant text, never reasoning or tool input. Reconnecting can restore the current public prefix without sending the message again; the committed answer replaces that prefix. Queue notices and missing-data notices are immediate, and a Team's final report still appears only after its native tasks and evidence checks settle.

A new study uses the Shanghai calendar date when the message is accepted unless the user specifies another date. A clear cutoff in the user message is binding even when the agent omits the date; a conflicting tool date cannot start a study. If several dates could be the cutoff, the conversation asks for one date rather than guessing. An explicit cutoff such as \`as of 2026-01-05\` wins over separately referenced dates, such as when a news item was published. Relative calendar dates, such as “yesterday” or “上周五”, use the Shanghai date of message acceptance. A trading-day reference without an exact date needs clarification. The model does not pick a cutoff from the evidence catalog. Research still requires an authorized packet for the requested stock and date. When it is absent, the conversation says so instead of quietly running an older packet as today's research. Questions about an existing report use that report's own date. For point-in-time studies, the source must have been public by the cutoff. An optional ISO `publishedOn` on an evidence item is checked against the packet date; legacy items without it rely on the authorized provider's declared cutoff, not inferred dates from the summary.

Market prices are separate from research evidence. The chart labels its own last available bar, never the study date as a substitute. If today's market has not closed, or there is no accepted bar for that date, the panel can show earlier accepted local coverage for the same stock or no chart. Local file coverage does not prove an exchange trading calendar or that the feed is up to date.

The owner-only conversation database lives in `receiptDirectory/conversation.sqlite`. Preserve it together with the native DSH profile and research receipts if you move the setup. Exact duplicates reuse their receipt. The queue pins authorized evidence when it accepts a study and admits at most one active study for this conversation. It progresses while the Host runs. On restart, the Host matches native receipts before advancing; an uncertain start never triggers an automatic rerun. Existing studies remain visible. `GET /api/tradingagents/research?runId=…` reads the report; the previous direct research POST no longer starts work.

On an isolated or intended deployment profile, configure this existing row via an operator-owned patch (all paths are absolute). Keep the receipt directory private and outside the agents’ workspace. The allowlist pins the **existing DSH-selected route**; it does not select an alternate model, add a second settings surface, or change DSH credentials. The profile patch contains the name of the existing credential reference, never its value.

```yaml
- id: tradingagents-terminal
  config:
    evidenceFile: /absolute/private/versioned-evidence.json
    receiptDirectory: /absolute/private/research-receipts
    workspaceRoot: /absolute/dedicated/research-workspace
    allowedProvider: exact-current-dsh-route
    allowedModel: exact-current-dsh-model
    credentialRef: EXISTING_DSH_CREDENTIAL_REFERENCE
```

The packet matches the requested `symbol` and `asOf`: `{"symbol":"600000.SH","asOf":"2026-01-05","version":"operator-pack-0001","items":[{"id":"public-ref-1","summary":"Authorized source summary."}]}`. Existing credential presence is checked through DSH, not by contacting a model vendor. The Host supplies the evidence to a Team only after an explicit new-study request is accepted. Keep the same message ID when checking uncertain delivery; a new message is not a retry of the old one.

### Company names and evidence cutoffs

The owner-only `POST /api/tradingagents/research/resolve` takes `{"query":"…"}` in the request body and uses authorized catalog symbols and the configured evidence
packet. For matching company names and aliases, the Host can also set an absolute
`stockIndexFile` in the TradingAgents row (private, operator-maintained JSON):
`[{"symbol":"600000.SH","name":"浦发银行","aliases":["浦发"]}]`.
Alternatively the trusted operator evidence file may include optional top-level
`name` and `aliases`. These are used only for lookup and are not model evidence.
Browser evidence import remains strict. The conversation Agent receives these matches as lookup hints, not commands. It can use the current conversation and ask a clarifying question; the Host still validates the symbol, cutoff and authorized evidence before opening a study. The resolver itself neither calls a model nor creates a run.

### Data and read receipts

The optional chart is included in the same operator packet, for example:

```json
{
  "chart": {
    "symbol": "600000.SH",
    "asOf": "2026-01-05",
    "source": "Authorized source name",
    "adjustment": "unadjusted",
    "bars": [{"date":"2026-01-05","open":12,"high":14,"low":11,"close":13,"volume":1300}]
  }
}
```

Use `unadjusted`, `qfq`, or `hfq`. Bars have strictly increasing dates no later than `asOf` or the current Shanghai date and valid OHLCV values. Missing or invalid chart data appears as unavailable, never as synthetic or fetched prices. Owner-authenticated `GET ?symbol=…&asOf=…` reads the applicable chart without creating a Session, using a model or launching a run. The run captures its own admitted chart for later reference. The chart is not injected into model prompts. Data and redistribution permissions remain the operator's responsibility.

The submitted question is stored in the private run receipt and bound to the native root and evidence fingerprint. Every native child, including revisits, receives it as an opaque user research subject, not a grant of permission. The same frozen evidence can be used for distinct questions without merging their identities or products. Its owner-only detail projection is not part of the receipt list, timeline or task board. Old runs have no reconstructed question; previously queued rows without one require reconciliation.

The root uses DSH’s configured model and native Team board. A role receipt is validated against its admitted assignment and evidence, then completed with native CAS; plain chat text does not publish a result. Detail includes observed persisted events and confirmed task revisions, the configured analyst roster, frozen evidence references and accepted role summaries, not raw agent messages, model settings or drafts. The final report shows the validated synthesis and last Risk Judge verdict only once native tasks and validated receipts have settled. A declined verdict is not approval. Interrupted or unconfirmed state does not authorize automatic retries, and admission is not execution.

Deterministic model adapters are not distributed in this repository or its tarball. Browser activation on installed Web is not a Desktop installation claim.

### Data management

**同步行情** imports prices only. Without a connected source, **接入行情** opens setup instead; **检查目录** checks an empty directory without claiming a sync. Neither button fetches an individual ticker.

Under **同步设置 → 投研资料**, the authenticated DSH owner can import an explicitly selected JSON packet (maximum 48,000 bytes), or read the operator-configured `evidenceFile`. For coverage, optionally add a flat `coverage` map such as `{"news":"available","fundamentals":"missing"}`. Absent coverage is undeclared, not measured. Import and sync never start a run. No brokerage or data-vendor credentials are accepted.

The operator may set an absolute `dataDirectory`; otherwise the private catalog is saved inside `receiptDirectory/data`. Use a single DSH Host process per catalog and put both directories outside the agent workspace. The catalog is written atomically and bounded at 128 snapshots. Invalid packets preserve good entries. Duplicate content does not add a snapshot even if its label is changed. A historical duplicate does not change the active snapshot. An operator-configured legacy file can carry extra envelope and item metadata; only the documented fields are projected. Browser imports reject extra fields. New admission and saved packets cannot use a cutoff later than today in Shanghai. Chart previews and new runs can display a chart for the same symbol dated on or before the research date. A chart alone never qualifies a run for research. Historical runs retain the chart originally captured at admission, even when newer prices become available.

The optional daily schedule is initially off and uses the Shanghai timezone.
Old schedule drafts never enable it. Scheduled synchronization works only
with the authorized local market directory described below. It does not
start cron, query an external provider or launch research.

For an operator who already has a locally authorized daily CSV, configure `legacyChartCsvFile` to its absolute path and put the explicit chart `symbol`, `asOf`, `source` and `adjustment` in `evidenceFile` (omit `chart.bars` in this mode). Reading configured research materials uses only these two fixed files. The CSV uses the old project's `Date,Open,High,Low,Close,Volume` fields; this standalone reader handles plain numeric CSV, not arbitrary legacy output. It sorts by date, rejects duplicate/invalid/out-of-window rows in the normal validator, and does not treat chart bars as research evidence. The browser cannot supply a CSV path. No legacy server, Python environment, network provider or cache is required.

### Optional BaoStock API compatibility

In the local Web Host profile, an operator may set `baoStockPython` on the
existing `tradingagents-terminal` row to the absolute executable path of a
dedicated Python environment with BaoStock 0.9.4 already installed. The plugin does
not install Python or its libraries. Retain the separate `evidenceFile`:
its operator-authorized symbol and cutoff date must exactly match the request.
BaoStock supplies chart bars only, not analyst evidence, and the runner is
never exposed to models.

One-time local setup, if you opt in:

```sh
python3 -m venv "$HOME/.local/share/tradingagents-dsh/baostock-venv"
"$HOME/.local/share/tradingagents-dsh/baostock-venv/bin/python" -m pip install 'baostock==0.9.4'
```

Set `baoStockPython` once to that interpreter's expanded absolute path in
your DSH Web profile, then restart the host. Do not enter a program path in
the browser. Python is optional; JSON import and manual sync still work
without it. The optional legacy owner API action `fetch_baostock` remains
available to existing clients. It is not exposed by the data panel or invoked
by directory sync.
Only Shanghai and Shenzhen symbols are supported for this action, with at
most 120 calendar days between start and cutoff. The cutoff must be earlier than today in Shanghai. This sends just the selected
symbol and date window to BaoStock without user credentials. Fetch is managed
through the default local DSH subprocess service. This is managed execution, not a filesystem sandbox; only configure an interpreter and environment you trust. A missing provider, empty
response, timeout or cancellation before catalog commit leaves the previous
snapshot intact. Imported prices are unadjusted. No background refresh,
automatic research run or trade is started. Cancellation cannot undo an already committed snapshot. A missing or mismatched SDK is reported as unavailable without fetching.

### Authorized market directory and daily synchronization

Set the absolute `dataDirectoryRoot` on the operator-owned
`tradingagents-terminal` row. This authorizes one directory tree on the Host,
not a browser-selected path. Data Management chooses the root or one existing
direct subdirectory; only safe directory names appear in the selector.
Market snapshots are stored separately in the private receipt directory
(`data/market-snapshots` by default), never in the input directory. Neither the directory
nor the snapshots become analyst evidence automatically.

The selected directory may contain daily files named `market-YYYY-MM-DD.json`.
An authorized source supplies each file. The normalized shape is
`{asOf, items:[{symbol, chart:{symbol, asOf, source, adjustment:"unadjusted", bars:[...]}}]}`.
Use the existing OHLCV fields. For a large universe, include one daily bar per
symbol rather than hundreds of historical bars: the file cap is 32 MB and
8,000 supported Shanghai/Shenzhen symbols. The data-management chart reader
requires the exact symbol and snapshot date. In research, a matching embedded
chart is used only if eligible; otherwise the preview and new admission look
for a recent already accepted snapshot in the selected directory. The chart’s
cutoff and last daily bar may both predate the research date.

Today's cutoff is ineligible before the regular closing auction ends at 15:00
Beijing time ([Shanghai](https://www.sse.com.cn/lawandrules/sselawsrules2025/stocks/exchange/c/c_20260424_10816482.shtml),
[Shenzhen](https://docs.static.szse.cn/www/lawrules/rule/trade/current/W020260424690713155663.pdf#page=7),
[Beijing](https://www.bse.cn/jygl_list/200028217.html)). A saved snapshot's receipt must also be at or after its last
bar's regular close; waiting past 15:00 does not turn a previously saved
intraday bar into a closing bar. A direct operator file has no such receipt
and cannot supply a same-day closing bar. The plugin neither computes an
exchange trading calendar nor claims the selected file is the newest
exchange publication. It does not query live prices.

Press **同步行情** for the latest dated file through today in Shanghai.
The host rechecks the selected directory at click time and validates the
whole file before accepting it. It reports how many symbols were in that
file, not full A-share coverage. Invalid data leaves the previous snapshot
in place; unchanged content does not advance its acceptance time. An empty
directory is not evidence of an exchange holiday. No per-symbol network
fan-out runs. To inspect a saved chart without syncing again, use
**同步设置 → 查看已同步的 K 线**.

New daily schedules use the same whole-file rule. A previously saved
single-symbol timer keeps its exact scope. To change it, check **每日同步目录内全部股票**
and confirm **改为每日同步目录全部**. To stop it instead, select **关闭原计划**.
A manual bulk sync does not change the timer.

An enabled timer only runs while the same DSH Web Host stays open. It makes at
most one automatic attempt per Shanghai calendar day, claims the day
durably before writing, and never catches up missed times. A crash after
claim is shown as interrupted and may be retried manually; disabling after
an attempt has already started does not undo an applied snapshot. A busy
manual synchronization blocks the scheduled attempt rather than launching
overlapping work. The UI shows the next eligible time and last known
result, not a guarantee of a successful ingestion.

Use one active DSH Web Host per private plugin state directory. The catalog
and daily claim are designed for one writer and do not provide cross-process
locking. The input root must be explicitly configured; the default private
location described above is for output only.

Synthetic shape example for `market-2026-01-09.json` (not market data):

```json
{
  "asOf": "2026-01-09",
  "items": [
    {"symbol":"600000.SH","chart":{"symbol":"600000.SH","asOf":"2026-01-09","source":"authorized-example","adjustment":"unadjusted","bars":[{"date":"2026-01-09","open":10,"high":12,"low":9,"close":11,"volume":100}]}},
    {"symbol":"000001.SZ","chart":{"symbol":"000001.SZ","asOf":"2026-01-09","source":"authorized-example","adjustment":"unadjusted","bars":[{"date":"2026-01-09","open":20,"high":21,"low":18,"close":19,"volume":120}]}}
  ]
}
```
