# TradingAgents-AShare for DeepSeek Harness Web

A native DSH Web client module. DSH owns the page, navigation, profile and client loader; the TradingAgents-AShare module provides the `TradingAgents-AShare` sidebar entry and the panel rendered in the host's main slot. This integration is separate from the legacy TradingAgents website and its API.

## Build and try locally

From the repository root. Requirements: Node 24 and an existing local DeepSeek Harness CLI (Web profile). The root npm lockfile supplies esbuild 0.25.12. Use a disposable checkout and a fresh DSH profile directory. No model account, real market data or existing DSH profile is needed to verify the sidebar and the unconfigured refusal path. An actual research run requires the authorized evidence and current DSH model route described below.

```sh
npm ci --ignore-scripts
npm run build
npm run pack:check
bundle_dir="$(mktemp -d)"
npm --cache "$bundle_dir/npm-cache" pack --offline --ignore-scripts --pack-destination "$bundle_dir"
bundle="$bundle_dir/tradingagents-dsh-0.1.0.tgz"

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
- An empty row was exercised in a disposable DSH Web 0.3.0-rc.2 profile with no model credential: the conversation store, the watchlist and the data cache were created under `$DSH_HOME/data/tradingagents`, and a study was declined for want of a model. A study started from an empty row on a working model is covered by `npm test` only.
- The market strip was looked at in the same disposable profile against a local data service from before protocol §6.12: the indices are that service's, and the line of the day's figures was drawn from made-up values.
- A study by horizon was not run on a model here. `npm test` covers its flow, prompts and validation; the settings page was exercised in a disposable DSH Web 0.3.0-rc.2 profile, and the report page was looked at with an earlier study's receipt re-sorted by hand into horizons.
- An analyst reading evidence on demand was not run on a model here, and no child agent has called `ta_evidence` in a real DSH: `npm test` covers the split, the readings, what later seats are handed and the tool scope, with the tool called by the test in the seat's place. The day-by-day tables were checked the same way and on made-up bars and flows; none was built from the live service's rows here. That a child is shown a tool the plugin registers and may call it once its preset's guard allows was read from the DSH 0.3.0-rc.4 tools service, not observed. Opening the page behind a news item was checked with a stand-in for DSH's web service, and its reading of a page on real pages fetched outside DSH; a seat has not opened one in a real DSH.
- Desktop installation was not exercised. The legacy website, scheduler, and API were not changed. No model credential, evidence file, fixture provider, or local receipt record is distributed in the tarball.

## One conversation, separate research runs

The owner panel sends text to `POST /api/tradingagents/conversation` with a request ID and reads the thread through `GET`. A persistent native DSH session interprets each turn. Its tools can read published research and the data the pages show, reply, or queue a new study. It neither runs a research Team inside the chat turn nor uses a stock-name parser to decide intent. Ask a question about published work while a Team is still running. A clear request for another study joins the queue without interrupting the current one.

Foreground replies stream into the same message when DSH reaches the dedicated public answer step. The owner-only stream carries the visible assistant text and, while there is none yet, what is being read and the end of what the assistant is thinking or last thought (at most 600 characters, as with a seat at work in a study). The thinking is drawn in the bar above the question box, where a study's seats are shown at work, and is never part of the answer; tool input is never sent. Reconnecting can restore the current public prefix without sending the message again; the committed answer replaces that prefix. Queue notices and missing-data notices are immediate, and a Team's final report still appears only after its native tasks and evidence checks settle.

A new study uses the Shanghai calendar date when the message is accepted unless the user specifies another date. A clear cutoff in the user message is binding even when the agent omits the date; a conflicting tool date cannot start a study. If several dates could be the cutoff, the conversation asks for one date rather than guessing. An explicit cutoff such as \`as of 2026-01-05\` wins over separately referenced dates, such as when a news item was published. Relative calendar dates, such as “yesterday” or “上周五”, use the Shanghai date of message acceptance. A trading-day reference without an exact date needs clarification. The model does not pick a cutoff from the evidence catalog. Research still requires an authorized packet for the requested stock and date. When it is absent, the conversation says so instead of quietly running an older packet as today's research. Questions about an existing report use that report's own date. For point-in-time studies, the source must have been public by the cutoff. An optional ISO `publishedOn` on an evidence item is checked against the packet date; legacy items without it rely on the authorized provider's declared cutoff, not inferred dates from the summary.

Market prices are separate from research evidence. The chart labels its own last available bar, never the study date as a substitute. If today's market has not closed, or there is no accepted bar for that date, the panel can show earlier accepted local coverage for the same stock or no chart. Local file coverage does not prove an exchange trading calendar or that the feed is up to date.

The owner-only conversation database lives in `receiptDirectory/conversation.sqlite`. Preserve it together with the native DSH profile and research receipts if you move the setup. Exact duplicates reuse their receipt. The queue pins authorized evidence when it accepts a study and admits at most one active study for this conversation. It progresses while the Host runs. On restart, the Host matches native receipts before advancing; an uncertain start never triggers an automatic rerun. Existing studies remain visible. `GET /api/tradingagents/research?runId=…` reads the report; the previous direct research POST no longer starts work.

### Where studies are kept and which model runs them

A plugin added from the plugin page has an empty `tradingagents-terminal` row, and runs with it.

- **Where.** With no `receiptDirectory` in the row, everything goes under DSH's home, `$DSH_HOME/data/tradingagents` (`~/.dsh/data/tradingagents` unless `DSH_HOME` is set): `receipts/` holds the finished studies and `conversation.sqlite`, `receipts/data/` the cached market data, the watchlist and this computer's id for the data service, and `workspace/` is the folder the research agents work in. The agents' folder is beside the receipts, never around them. Folders are made on first use, readable by the owner alone.
- **Which model.** With none of `allowedProvider`, `allowedModel` and `credentialRef` in the row, a study uses the model DSH is set to, provided DSH can route to it: the provider is registered and lists that model, which is what DSH's own model selector offers. If DSH has no such model, or its catalog cannot be read, the study is declined (`AUTHORIZED_MODEL_UNAVAILABLE`) before anything is fetched or started. Switching DSH to another model moves later studies to it.
  The settings page can give studies a model of their own out of those DSH lists; the conversation stays on DSH's. A chosen model that DSH no longer has is a refusal (`STUDY_MODEL_UNAVAILABLE`), never another in its place. With a pinned route there is none to choose.
- **How much the seats think.** Left alone, the analyst runs at the lowest reasoning level the model offers (off where there is one), the two sides of the debate at the lowest that still reasons, and later seats at the model's own setting. The settings page can give every seat one level instead, and any seat a level of its own. What was chosen is kept when the model changes: a model without that level is asked for the next below it, or else for its lowest. The levels are the ones DSH declares for the model; a model that a custom provider lists by hand has none until its row in DSH's profile declares `reasoningEfforts`. On `openai-completions`, an `off` left empty sends nothing and the model goes on thinking, unless `compat.thinkingFormat` names the form its endpoint takes.

An operator may instead write the row (all paths are absolute). A row that names `receiptDirectory` is used as written and nothing is filled in for it: a `workspaceRoot` left out then means the agents work where DSH opens a new session, and a `receiptDirectory` that is not an absolute path is refused (`RECEIPT_STORE_UNCONFIGURED`) rather than replaced. Keep the receipt directory private and outside the agents’ workspace. Naming any of the three route settings pins the route, and then all three must hold: the allowlist pins the **existing DSH-selected route**; it does not select an alternate model, add a second settings surface, or change DSH credentials. The profile patch contains the name of the existing credential reference, never its value.

```yaml
- id: tradingagents-terminal
  config:
    # driver: host            # default; 'coordinator' keeps the older model-driven loop
    # debateRounds: 1         # bull/bear rounds when the owner has not chosen (1 or 2)
    # mode: standard          # quick or standard when the owner has not chosen
    # horizons: [short]       # the horizons a study looks at when the owner has not chosen (short, long or both)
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

Use `unadjusted`, `qfq`, or `hfq`. Bars have strictly increasing dates no later than `asOf` or the current Shanghai date and valid OHLCV values. Missing or invalid chart data appears as unavailable, never as synthetic prices. Owner-authenticated `GET ?symbol=…&asOf=…` reads the applicable chart without creating a Session, using a model or launching a run. The run captures its own admitted chart for later reference. The chart is not injected into model prompts. Data and redistribution permissions remain the operator's responsibility.

The submitted question is stored in the private run receipt and bound to the native root and evidence fingerprint. Every native child, including revisits, receives it as an opaque user research subject, not a grant of permission. The same frozen evidence can be used for distinct questions without merging their identities or products. Its owner-only detail projection is not part of the receipt list, timeline or task board. Old runs have no reconstructed question; previously queued rows without one require reconciliation.

The root uses DSH’s configured model and native Team board. A role receipt is validated against its admitted assignment and evidence, then completed with native CAS; plain chat text does not publish a result. Detail includes observed persisted events and confirmed task revisions, the configured analyst roster, frozen evidence references and accepted role summaries, not raw agent messages, model settings or drafts. The final report shows the validated synthesis and last Risk Judge verdict only once native tasks and validated receipts have settled. A declined verdict is not approval. Interrupted or unconfirmed state does not authorize automatic retries, and admission is not execution.

When a role returns malformed output, the host first tries local format repairs and runs the same validators. A bounded JSON draft can receive one correction with the specific validation error, then one fresh generation if needed. With no usable draft the role gets just one fresh attempt. The research timeline shows each correction and retry.

If these attempts fail in a host-driven study, choose **从失败处继续** on the failed conversation turn once the queue is idle. This uses the same study, date, frozen data, completed roles and DSH board. A saved director proposal can proceed directly to review if it now validates. Otherwise only unfinished roles run again, which may consume model tokens. A changed board, uncertain task ownership, missing root or unconfirmed commit prevents resumption. Reopening the plugin alone never starts a retry.

Deterministic model adapters are not distributed in this repository or its tarball. Browser activation on installed Web is not a Desktop installation claim.

### Data management

Users do not manage data. Daily bars, reported results, announcements and
news come from the **TradingAgents-AShare Cloud data service** when a study or a chart
needs them. Nothing is installed, and no Python is involved. It is the only
automatic source. When it cannot answer, the plugin says why instead of
switching to another source.

- **Free without signing in:** each installation gets a small free allowance
  for the month with a limit a day, counted per stock per day against a random
  device id that the plugin makes on first run. The installations of one network
  that are not signed in also share an allowance; when that one ends the plugin
  says it is the network's. The numbers are the service's.
- **Paid plans belong to an email account.** **设置 → 数据服务** shows what is
  left today and this month beside a plan on sale: its price and its stocks a
  month drawn to scale against the free ones. The price and the numbers are the
  purchase page's own (`GET /web/state`, read with the account at most once a
  minute); when they cannot be read the button stands without them. Until the
  service says buying is open there is no purchase button: the page names the
  users' QQ group, whose owner can turn a plan on for the account's email. The
  plugin has it at its next request, with nothing to enter. During a free
  period no plan is shown. Payment happens only on the purchase page (Alipay). To
  use a plan on this computer, the owner presses **登录**, types the purchase
  email, gets a six-digit code by mail and enters it. The
  service returns a key of the account bound to this computer, kept in the
  private data directory and never shown. The same works on a new computer or
  after reinstalling. A key from the purchase result page can also be pasted.
  **退出登录** forgets the key here, and the computer goes back to the free
  quota. An operator may also set `cloudKey` on the `tradingagents-terminal`
  row; it is used only when the owner has no key on that computer.
- **Signing in without a plan:** an email account that has bought nothing can
  sign in too, for free. Its allowances are larger than those without signing
  in and are the account's own, over all its computers and whatever the network.
  The page shows it as 免费 with the account's email.
- **Where it is:** the plugin connects to `https://ta.xiruistar.cn`
  (`defaultCloudUrl` in `src/host/cloud.mjs`) with nothing to set. An operator
  may set `cloudUrl` to another deployment or, for development, to a test
  service (HTTPS, or `http://127.0.0.1`). An address that is not accepted leaves
  the service off, and studies without an imported packet are refused with
  "云端数据服务还没开通".
- **When it cannot answer:** a used-up allowance stops the study and says whether
  it is the day's or the month's, when it comes back, and the way on: signing in,
  a plan, or the group. An expired sign-in, or an installation or account the
  service has suspended, stops it with that reason. What costs nothing, such as
  the boards and the market, goes on. An outage stops a study that got nothing.
  If only part failed, the study runs and the progress list says what is missing.

**Usage statistics.** At most once a day the plugin sends `POST /v1/ping` with its
version, `desktop` or `web`, and the operating system, under the same random
device id. The service keeps the days a device was seen and the province or
country of its address. The address itself is dropped once its place is known,
and after about three days otherwise. To limit new free devices, the service also
keeps for about three days how many each address brought, without their ids. What the
installations of one network take without signing in is counted under a keyed hash
of the address and the month; the address itself is kept beside it for three days,
so that the operator can tell bulk downloading, and an account keeps a hash of the
network it was made from. These counts are for the limits,
not the statistics, and turning the statistics off does not change them.
`usageStats: false` on the `tradingagents-terminal` row, or `DO_NOT_TRACK=1` in
the environment of DSH, turns it off; use it for test profiles.

**Newer versions.** About once an hour the plugin asks an npm registry which
version of `tradingagents-dsh` is the latest: `GET /tradingagents-dsh` on
`registry.npmmirror.com`, and on `registry.npmjs.org` only when the mirror
cannot be read. The request names the package and nothing else: no device id,
no key, nothing about the user or the installation, and the data service is
not asked; the registry sees the address the request comes from, as any site
does. When that version is newer than the one running and was published
at least a day ago (DSH does not install a younger one), the bar shows a
small mark naming it; the mark opens the settings page, which gives both
versions and the steps to update. A failed request is tried again an hour
later and changes nothing. `updateCheck: false`
on the `tradingagents-terminal` row turns it off.

Daily bars are cached per stock:

- **Where:** one JSON file per symbol under `bars/tradingagents-cloud/<SYMBOL>.json`
  in the private data directory (`dataDirectory`, or `receiptDirectory/data` by
  default). Keep it outside the agent workspace and use one DSH Web Host per
  directory.
- **Only closed days:** a day is stored once it is after 16:00 in Shanghai that
  day (the close is 15:00; STAR after-hours trading ends at 15:30). The last
  three days stay open until a bar for them arrives.
- **Only missing ranges:** only the uncached part of a range is requested. A
  failed or invalid response keeps what is cached; no bar is synthesized or
  carried forward.
- **Pinned per run:** a research run captures the chart it was admitted with
  into its receipt. Later cache updates never change an earlier run. The chart
  is shown to the owner; the models get a factual summary of it (see below).

`GET /api/tradingagents/data?symbol=&asOf=` reads the chart for one symbol and
date through the same cache, without creating a Session, using a model or
launching a run. No page shows it.

`dataDirectoryRoot`, `baoStockPython`, `barSource`, the previous
market-directory schedule and the whole-market sync (`marketSync` in an older
catalog) are no longer used and are ignored if still present.
The old owner API actions `schedule`, `fetch_baostock` and `set_directory`
return `INVALID_INPUT`.

### Evidence gathered on demand

Naming a stock is enough to start a study. When no packet was imported for
that stock and research date, the host gathers evidence as the study is
admitted, caches it under `evidence/<SYMBOL>/<date>.json` in the private data
directory, and pins it to the run like an imported packet:

| Kind | What becomes evidence |
| --- | --- |
| Daily bars | One factual summary of the pinned chart (closes, 5/20/60-day change, moving averages, range, volume) |
| Market | One line on the whole market at the research session: the share of stocks that rose, the median change, moves of 9.8% or more, turnover, the stocks at their price limit, and the equal-weight index over 5 and 20 sessions and against its 20-session mean; and one line on the main indices |
| Boards | One item per board the stock is in, up to twenty (and lines naming them all when there are more): the board's members' median change over 5 and 20 sessions beside the market's, how many rose 9.8% or more, its place among the boards, 主力 net over 5 sessions and how much of it is one stock's, median P/E and P/B; then the stock inside the board: its return beside the other members' median, and its place by return, P/E and P/B |
| Chips | One item (`chip-`) on where the float was last bought, estimated from about three years of the stock's sessions and their turnover: the average cost, the share that cost less than the close, the ranges 90% and 70% of it lies in with their concentration, the price with the most chips, the same two readings 5 and 20 sessions earlier, and the shares by price band |
| Trading facts | An item each on three things the exchanges publish: the stock's days on the list of unusual trading (龙虎榜) in the last 20 sessions (`flow-list-`: the stated reason, what the listed seats bought and sold, and how many of the top five on each side are 机构专用), its block trades (大宗交易) in the last 60 (`flow-block-`: price against that day's close, amount, buyer, seller), and its margin balance (融资融券, `flow-margin-`: the financing balance and its change over 5 and 20 sessions); and one with the seats of the newest day on the list (`flow-seats-`) |
| Reported results | Up to four periodic reports disclosed on or before the research date (revenue, net profit and their year-on-year change, EPS, ROE, gross margin) |
| Holders | Two items: what the ten largest holders of the float have together at the last disclosed period, who came into and left that list, the largest holder of all shares, and the number of holders at up to eight periods (`hold-`); and the ten by name, each with its shares, its share of the float and its change (`hold-list-`) |
| Announcements | Up to ten titles from the 90 days before the research date |
| News | Up to eight items from the 30 days before the research date |

Every seat sees all of it. Nothing dated after the research date is used. If a kind cannot be
fetched or has nothing in that window, the study still runs: an evidence item
tells every role what is missing, the card shows it, and the progress list
shows each kind as it was gathered. If nothing at all can be gathered, no
study starts. A cached result for a past date is reused once every kind was
fetched; otherwise it is fetched again after an hour. A kind the service could
not be reached for is asked for again the next time, that kind alone. What the service refused
(a used-up allowance, a block, a sign-in that no longer holds) is never kept, so
after signing in, or once a plan is on, the same stock is asked for again.

The market and board items come from `/v1/market_context`, which answers
with one row per board. A board is a concept when the cloud
service holds concept members, and the stock's industry otherwise; the item
says which. A stock sits in many concepts, a large one in a dozen or more:
the service orders them by their 20-session strength, and every one gets an
item of its own while the study's evidence has room (50 items and 48,000
bytes with the chart), up to twenty. A stock in more than fit gets the
strongest in detail, after lines that list every concept with its rank, its
members' median change and its size.
Concepts with too few or too many members, and lists that are not themes
(融资融券, 沪股通, a provider's own indices), are left out.

The market item also states the session's turnover beside its daily mean
over 5 and 20 sessions, how many stocks closed at the up-limit and at the
down-limit price beside the previous session's counts, how many reached the
up-limit and closed below it, how many of the limit-ups are in a run of two
or of three sessions or more and the longest run, and how the previous
session's limit-ups did that day. A second item, from `/v1/indices`, lists
上证指数, 深证成指, 创业板指, 科创50, 沪深300, 中证500 and 中证1000: the close,
the change that day and over 5, 20 and 60 sessions, the close against its 20
and 60 session means and against the highest close of 60 sessions. Both are
numbers as they were, with no word for the market's mood or state and no
score. A service from before these columns or that endpoint leaves them out,
and the study does not count that as a gap.

They are facts for the seats to weigh: the service sends no market-state
label and no ranking of what to prefer. Membership is a snapshot, not
history: a concept item states the day its members were taken, an industry
item says it is today's classification; prices, money flow and valuation are
the window's own. A stock in no such concept, or in an industry too small to
summarise, gets one item that says so. A service from before the endpoint
gives a named gap.

Daily bars are unadjusted, so a dividend or a bonus issue leaves a step in the
closes. The service sends each session's restated previous close; where it is
not the close of the session before, that session is an ex-rights day. The
daily item then states its 5, 20 and 60 session moves allowing for those days,
the way the market and board items do, names the days and says that prices,
averages and the high and low are still as traded. The watchlist measures the
move since the last study the same way. A service that does not send the
restated close leaves the item as it was, on unadjusted closes.

The money flow item states the net of the large and extra-large orders. Each
size's buys and sells are counted by order amount, so the sizes net to zero
and the small and medium orders only mirror the main ones; the item says so
rather than presenting them as a second signal.

The trading facts come from `/v1/trading_facts` and go with the money flow.
Each item states the sessions it looked at, and says so when there was
nothing in them or when the stock cannot be bought on margin. A stock with
none of the three gets no item and no note of a gap. Each keeps to about 480
characters, so that a busy stock leaves the others their room, and says how
many listings or trades it had to leave out. A reason about
three sessions has the amounts of all three. The list comes out in the
evening, block trades later that evening and margin balances on the morning
of the next session, so an item may end a session before the research date. Who a seat
stands for and why it traded are not published, and the items do not guess.
The endpoint counts toward the stock a study already pays for, so it spends
no further unit. A service from before the endpoint leaves the kind out, and
the study does not count that as a gap. Evidence a past date was given before
this kind existed stays as it is. When only these could not be read, or took
longer than eight seconds, the study goes on without them; they are asked for
again by themselves later that day, and the rest is not fetched again.

The chip item is an estimate and says so. Each session's turnover is the
share of the float that changed hands; those shares are taken to have been
bought across that session's range, most near its typical price, and the
shares held before are taken to have been sold in proportion. Across an
ex-rights day the earlier costs are scaled the way the exchange restated the
previous close, so every price is in the terms of the last session. What did
not change hands in the sessions used is left out, and the item states how
much of the float they cover: a stock that trades little is covered less. It
is made from `/v1/daily` and `/v1/daily_basic` for the stock a study already
pays for, so it spends no further unit; a stock with fewer than 60 sessions
of turnover gets no item, and the note on what is missing says so. Nor does
one with a session that lacks its prices or its restated previous close:
that session could not be told from an ex-rights day, and a guess would move
every earlier cost.

The holder items come from `/v1/holders` and read the two latest periods
disclosed by the research date. A row counts from the day it was announced,
not from the period it is about: a study as of mid October does not know the
quarter that ended in September. Each item states its period and that day.
New and gone are said of the list of ten, whose members may hold shares
without being in it. Where a bonus issue came between the two periods the
changes allow for it, and the item says so. They say what moved and attach no
reading to it. The endpoint counts toward the stock a study already pays for,
so it spends no further unit. A service from before the endpoint leaves the
kind out, and the study does not count that as a gap. Evidence a past date
was given before this kind existed stays as it is, without the holders. When
only these could not be read they are asked for again like the trading facts.

The price summary and the money flow item each add up a stretch of sessions.
Beside them a study carries the same sessions one by one, for a question that
turns on which day something happened: the last 20 sessions of the chart
(`bars-`: open, high, low, close, the change on the session before and the
volume) and the sessions the money flow item adds up (`flow-days-`: the main
orders' net inflow and its two sizes). A table is one item with the newest
session first, and goes on in a second item only when its rows are too long
for one. They are made from what a study already fetches, so they cost no
request. A stock in more boards than fit has one board fewer with an item of
its own for them.

The rest come from the cloud service's `/v1/daily_basic`, `/v1/moneyflow`,
`/v1/fina_indicator`, `/v1/anns` and `/v1/news` endpoints. Stock names for matching questions come from its
`/v1/stock_basic` list and are refreshed in the background weekly; a bare
six-digit code always works. Set `autoEvidence` to `false` on the
`tradingagents-terminal` row to require imported packets as before.

### Research modes

Under **设置 → 研究模式** the owner chooses how much of the team the next
study uses. An operator may set a default with `mode` on the
`tradingagents-terminal` row; the owner's saved choice wins over it. Studies
already admitted keep theirs.

| Mode | Seats, in working order | Model calls (one round) |
| --- | --- | --- |
| 快速 `quick` | The research director reads the evidence and sums it up. | 1 |
| 标准 `standard` (default) | One analyst, who reads the evidence the question needs (see *Reading evidence on demand*); the researchers for and against together; the research director's summary; one reviewer. | 5, in four steps |

- In a standard study neither side of the debate reads the other's reply of
  the same round; with two rounds each answers the other's first reply. The
  reviewer returns pass, revise or reject. A revise sends the summary back to
  the research director once.
- A quick study has no analyst, no debate and no review. Its outcome is
  **快速研究 · 未复核**, its report says what it went without, and the figure
  check below still runs. The debate setting does not apply to it.
- A study started before this version keeps the seats it was admitted with,
  the analysts by desk included, and is read as before.
- The native Team board has four stages (Analysis, Research, Proposal, Risk
  review) in a standard study; a quick study has Proposal alone.

Every seat's prompt now opens with one line on what that seat is there to do.
Before, a seat knew only its role id.

### Conclusions and wording

A study concludes no direction. The research director's summary (研究小结)
says what the evidence establishes and what stays unresolved, then lists the
points in favour (有利的论据) and the points against with the risks
(不利的论据和风险). No seat calls the stock bullish, neutral or bearish or
forecasts its price: every prompt says so, the summary's output schema has no
field for a stance and a reply that carries one is refused, and the reviewer
sends back a summary that concludes a direction in its wording. That last
check is a model's reading, not a code check. Every role is also told never
to give buy, sell or hold calls, price targets, position sizes or stop-loss
levels. Every published report ends with "仅为研究参考，不构成投资建议。"
The conversation assistant follows the same rule when it answers about a
study.

### Claims and the figure check

Every seat except the one that states the view returns its report as `text` and one to eight
`claims`. A claim is one sentence with the one to four evidence items that
state it. A reply without claims is unusable and is asked for once more, like
a reply that is not JSON. Studies from before claims keep their reports as
they were.

The Host then checks figures without a model. A figure is a number with a
decimal point, a percent sign or a money or multiple unit (亿, 万, 元, 倍);
dates, stock codes and bare counts such as "近 5 日" are left alone, and a date
written out in the evidence (2026-12-18) is not a number it states. A claim's
figures must appear in the evidence that claim cites; the figures in `text`,
anywhere in the evidence the product cites; the view's summary, basis and
risks, in the proposal's evidence. Rounding is allowed to the precision the
figure was written with ("约 650 亿" matches 646.27 亿), and amounts match
across 万 and 亿.

A figure that is not found is marked **未在引用证据中找到** beside the sentence
that has it, in the panel and in the copied report, and each product shows a
line such as "数字核对：8 个数字，2 个未在引用证据中找到". A figure written to a
decimal place that another evidence item of the same study states is a missing
reference rather than an untraceable number: it is shown as a plain note,
**出处没有列入引用**, with up to three of those items, and counted apart
("1 个的出处没有列入引用"). A whole number is never traced this way, because it
turns up in too many items by chance. Later seats receive the same list and
are told to cite the named items when they use such a figure, and to rely on
any other only if they find it in the evidence themselves. The check never
refuses a product: a figure a seat worked out itself is not in the evidence and
is marked too, unless the same text writes out the sum or difference it came
from right beside it ("相差1.60个百分点（按91.18%减89.58%计）"), the cited evidence
states both terms and the result is right, its sign included unless the wording
gives only a size (相差, or a fall written without a minus). Those are counted
apart ("1 个按文中写明的算式算出").
Apart from that it does not check the direction of a change stated in words, and it is worked
out on each read from the pinned evidence, so nothing about it is stored.

### Watchlist

**自选股** in the header opens the owner's list of watched stocks, up to 30,
stored as `watchlist.json` in the private data directory. A stock is added by
name or code; a text that names several stocks is asked back.

Each stock shows its last finished study (research date, and 快速研究
when nothing reviewed it) and one line on where it stands:

| Line | Meaning |
| --- | --- |
| 还没研究过 | No finished study of the stock yet. |
| 还没检查 | A study exists; nothing has been compared with it since. |
| 有 N 条新资料 | The last check found N reports, announcements or news items newer than the study. They are listed under the stock. |
| 没有新资料 | The last check found none. A kind that could not be fetched is named beside it, because something new may be hiding there. |
| 研究额度用完了… and the like | The check could not gather; the reason is the data service's. |
| 正在研究 | A study of the stock is queued or running. |

While a session is under way each stock shows its price. The service serves so
many stocks' live prices a day; for those it leaves out the page shows the last
close kept on this computer, when there is one, and one line says how many were
left out and whether signing in shows more. The conversation, asked for the
prices of given stocks, says the same: how many were left out, and never that the
market is closed for it.

Under a stock stand the day its company plans to publish its next report, with
the day it was planned for before when it was moved, and the latest forecast
(业绩预告) or preliminary result (业绩快报) of the last 60 days, in the company's
own category and figures with the day it was announced. The top of the list
names the stocks that plan to report within 14 days. TradingAgents-AShare Cloud
refreshes these once a day; reading them spends no research quota. The
conversation answers from the same dates. A service without them, or one that
does not answer within two seconds, leaves the list as it is. The day a plan
was moved from is known only for moves made since the service began to keep
them.

**检查变化** (one stock) and **检查全部变化** gather the day's evidence for the
stock exactly as a new study would, and compare it with the last finished
study:

- An item counts as new when it was published after that study's research
  date, or on it without the study having had it. Only reports,
  announcements and news count; prices, valuation and money flow change every
  day and are not "news".
- The price line gives the change in close from the study's research date
  (the session on or before it) to the latest session, and the sessions
  between.
- A check costs what gathering costs: one data unit per stock per day, shared
  with a study of the same stock that day, which then reuses what was
  gathered.
- A check starts no study and states no view. **更新研究** sends an ordinary
  message to the conversation ("更新研究 贵州茅台 600519，截至今天；上次研究的日期是 …"), which
  queues a study of today like any other request.
- A check belongs to the study it was compared with. When a newer study of
  the stock finishes, the old check is dropped.

**收盘后自动检查** makes the same check by itself once each trading day, for
every watched stock that has a study. It is off until the owner turns it on, on
the watchlist page or in the settings, and begins with the next close.

- It starts at 16:15 Beijing time, when the service normally has the day's
  close (it begins to sync it at 16:00). The service's newest closed session
  decides whether the day was a trading day; asking for it costs nothing. While
  the close is not there, or the service cannot be reached, it tries again after
  10, 20, 30, 60, 60 and 60 minutes, then lets the day go. The page then says
  that the day was not checked, but only of a day known to have been a session:
  the service has intraday movers of it, which it keeps until midnight and which
  cost nothing to read. Of a day without any, such as a holiday, it says nothing.
- DSH must be running. If it was not, the check is made at the next start, for
  the latest closed session only, and never twice for one.
- Each stock takes one unit, as with 检查变化. When the service refuses for the
  allowance, it stops until the next trading day and the page says how far it
  got. A run broken off goes on with the stocks not yet checked, and so does one
  for which results, announcements or news could not be fetched; a kind the
  service does not offer is not waited for.
- Evidence gathered before 16:15 that day is gathered again, so what came out in
  between is seen. A stock counts once a day, so this takes no second unit.
- A line above every page says how many stocks have new documents: financial
  results, announcements or news that no earlier check of the same study listed.
  A price move alone does not raise it; a watched stock's moves during the
  session have their own line. It stays through later checks until the list is
  opened or it is put away, and goes when the stock is studied again or removed.
  The system's notification says the same once for a check that found something,
  with names and counts; a browser asks for permission when the check is turned on.
- Turned off, it stops after the stock in hand, also when it was turned off in
  another DSH on the same directory. Turned on again, it begins with the next close.
- The time is kept in the plugin's Host, not in DSH's 自动化任务: those hand an
  instruction to an agent, which would call a model. Beside
  `watchlist.json`, `watch-auto.json` holds the switch, `watch-auto-run.json` how
  far the checks have got and `watch-auto-seen.json` what the owner has seen.

The list is served on the data route to the owner only: `GET ?watchlist=1`,
and `POST` with `{"action":"watch","symbol"|"query"}`,
`{"action":"unwatch","symbol"}` or `{"action":"watch_check","symbol"}`. The check after the close is
`GET ?watchAuto=1`, `{"action":"watch_auto","enabled"}` and
`{"action":"watch_auto_seen","at"}`.

### The market strip

When Cloud offers `/v1/spot`, the panel polls for indices every 10 seconds, watchlist quotes every 15 seconds and market breadth and boards every minute while visible. Each reading carries Beijing exchange time. An unavailable feed leaves the dated closed series in place. The panel requests the closed tables at most once every five minutes.

A current-day study admitted during trading can freeze a stock quote, index readings and breadth alongside the closed evidence. The study then looks at the session as a horizon of its own (see [Horizons](#horizons)). The live candle is an overlay on unadjusted charts and never enters the moving averages. Later prices never replace research evidence. Historical requests and imported packets do not request spot evidence.

### The market page

**大盘** opens with 市场状态 when the service sends one: a name for where the
equal-weight index of all stocks closed, given by a fixed rule from two facts.
Its 20-session mean rose, fell or stood still over five sessions (a change
under 0.5% is flat), and the close is above or under it: 上升 (up, above),
回落 (up, under), 震荡 (flat), 反弹 (down, above) or 下跌 (down, under). The
page gives the figures that met the rule and how many sessions the state has
held. It describes closed sessions and says nothing of the next one. Under it
the page counts what followed the same state in past sessions: how often the
index was higher 1, 5 and 20 sessions later, with the number of stretches the
count rests on, its margin, and the same share over all sessions to hold it
against. Where a state has come up too few times the page says so and gives
no figure. It is a count of the past, not a forecast.

Below it the market is laid out in three sections, each with the sessions before
the last close as well as the close itself. 指数走势: a tile for each index
with its close, the day's change, a line of its closes over the last 60
sessions drawn from the first of them (every tile on one scale), and its
change over 5, 20 and 60 sessions; under them the same for all stocks
weighted alike, and a table of each index's distance from its 20 and 60
session means and from the highest close of 60 sessions. 涨跌家数: how many
stocks rose, were flat and fell, then columns of the count that rose and
fell and of the median change for each of the last 20 sessions, and the moves
of 9.8% or more. 市场情绪: columns of the closes at the up and down limit
and of the turnover for each session, with the limit-ups that did not hold,
the runs of limit-up closes and how the day before's limit-ups fared. A
chart reads out the session under the pointer; the figures behind the charts
are also a table at the foot of the page.

During a session the page lays the snapshots over the closed figures: the
indices' prices on their tiles and one more point on their lines, and the
counts as one more, lighter column marked 盘中 with the time it was taken.
Turnover so far is shown but not compared with a full day's. Once the day's
close is synced, usually from 16:00 Beijing time, the snapshots are dropped.

**盘中异动 (movers).** While a session is under way the page opens with what
moved sharply, the newest first: a fast rise or fall within a few minutes, a
burst of turnover against the stock's own pace of the day, a price limit
reached, and an upper limit lost. The service works these out once for
everyone from its own sweep of the whole market, about a minute apart, so the
list is the same for every reader and costs no unit; the panel reads it each
minute through `GET /api/tradingagents/data?movers=1`. The list can be
narrowed to the watched stocks or to one kind; a row can be sent to the
conversation as a study request or put on the watchlist. The list holds the
market's newest 200 events and every event of the watched stocks, which are
asked for by name so that one from the morning is still there in the
afternoon; when the market has had more than the list holds, its count is
shown with a `+`. The strip above every page shows that count, and when a
watched stock has an event the owner has not looked at it says so once, until
the list is opened or the note is put away. A watched stock's newest event is also marked on the watchlist.
After the close the day's list stays until midnight. Each event says what
happened and when, with its figures; the page does not say what it means or
what follows. A service that does not offer movers leaves all of this out.

**A stock's quote.** In the movers, in a board's members and on the
watchlist a stock's name is a button. It opens the stock beside the page (a
sheet over it on a narrow window): the price and the day's change, with the
time of a live one and the date of a close; the last 120 sessions as bars
with volume and the 5, 10 and 20-day averages; the change over 5, 20 and 60
sessions, compounded from each session's own change so that an ex-rights day
is not a fall; the highest and lowest price of the window as traded; the
stock's movers of the day; and 研究 and 加自选, as in the rows. Escape closes
it and the focus returns to the name. The owner's data route serves it as
`GET ?quote=600519.SH`, from the service's `/v1/quote`.

Looking spends none of the research quota. The service counts it by itself,
distinct stocks a day inside a number for the month, a second look the same day
being free: fewer without signing in, more signed in, more again on a plan. The
numbers are the service's, and the panel says how many are left today and this
month. When none is, it says which of the two ended, when it comes back, and the
way on: 登录 where that raises the number, else a plan. The
host keeps what was read for a minute while stocks trade and ten minutes
otherwise, and shows the day's last reading when the service cannot be
reached. An open panel keeps the newest live price it has seen, and after the
close reads the quote again until the day's own bar is in it. A service from before quotes answers 404, and the panel says that it
offers none.

The figures are the service's; the page calls nothing strong or weak. It
reads `GET /api/tradingagents/data?market=1`, the route of the strip, and the
strip's snapshots; none of it spends a unit. A service that does not send
the two series yet leaves the page with the close's figures and the table.

Asked about the whole market, the conversation reads the same figures with
its `ta_read_market` tool and answers from them alone, naming the session
they are of. The state comes with its rule, under the same terms as on the
page. It forecasts nothing.

### What the conversation can read

The conversation's model sees only the tools on its allow-list, and each one
is a reader the pages already use, worded by the Host. It calls the one a
question needs; nothing is read unasked.

| Tool | Reads | Spends a unit |
| --- | --- | --- |
| `ta_read_research` | a finished study and its evidence | no |
| `ta_read_market` | the whole market at its last closed session | no |
| `ta_read_boards` | the ranking of every board, or one board's members and its last 20 sessions | no |
| `ta_read_news` | the newest three briefings | no |
| `ta_read_intraday` | snapshots of the session under way: the market, the boards, one board's members, or up to ten stocks; and the day's movers | no |
| `ta_read_stock` | one stock as of today: price and volume, valuation, money flow, the trading facts, the chip estimate, the latest results, the holders, announcements and news, and its boards | one per stock per day |
| `ta_read_watchlist` | the watched stocks and each one's latest study | no |
| `ta_screen_fields` | the figures, markets, industries and boards a screening rule may use, and the saved rules | no |
| `ta_screen_stocks` | the owner's own rule run over every Shanghai and Shenzhen A share at the last closed session | no |

`ta_read_stock` gathers what a study of that stock would be given today,
through the same cache, so a study of it on the same day asks the service for
no more. A message reads at most three stocks, and only the stocks it names; up
to ten after the assistant has said what they take and the owner has agreed.
It answers questions of fact; a request to analyse a stock still starts a
study, and asked whether one is worth buying, the assistant offers a study or a
check against a strategy the owner has saved. One question may take several
readers in a row. From all of these the conversation reports what happened and
ranks or compares when asked. It may name possible reasons, marked **推测**
with what they rest on. It recommends no board and no stock, and
forecasts nothing. When a reader has nothing, it says so and does not answer
from memory.

### Boards

**板块** opens a paged heatmap. Size represents member count. Colour represents the selected median return or five-session net flow. A board opens its stock heatmap, sized by intraday turnover when available or absolute five-session net flow otherwise. The day column uses fresh quotes when available. Longer windows and flows use completed sessions. Both levels support a list and filtering. Select a member for **研究** and **加自选**.

A board also shows its own trend over its members: the last 120 sessions as one line with the members' turnover under it, the changes over 5, 20 and 60 sessions, and the share of members that rose. A board has no price of its own, so the line starts at 100 and moves each day by the mean of its members' changes, all weighted alike; the 5, 20 and 60 session changes are the line's own. The list and the heatmap give a board the median of its members instead, so the two differ a little. It is worked out with today's members for past days too, and the page gives the date the members are of. During a session the last point is a snapshot with its time. A data service from before this series shows the members alone.

The panel reads the owner-only data route: `GET /api/tradingagents/data?boards=1`,
`?board=<name>` and `?boardSeries=<name>`.

### Screening

**选股** holds the owner's own rules. The owner says the conditions in the box
there, or in the conversation, and the assistant puts them into a rule: which
stocks to look at (every Shanghai and Shenzhen A share, boards, industries, markets, the
watchlist or symbols named), and conditions, each a figure with a lower or an
upper bound. It adds no condition the owner did not state. Where the words
give a direction and no number, it chooses one and the page marks it
**未指定，按此计算**. Asked to pick good stocks with no condition, it runs
nothing and asks for one.

What is said in that box is answered on the same page: each thing the assistant
reads or runs is a line with what came of it, under it what it is thinking, and
then the answer with the rule and its stocks. The next message in the box goes
on from there. It is the same conversation as on 研究, where 完整对话 leads. The
lines are kept only while DSH runs; the answer stays in the conversation.

The rule stands beside the answer with how many stocks each condition leaves.
Its numbers can be changed there and the rule run again, a condition taken
out, and the rule saved under a name. The stocks are in the order of their
codes unless the owner asks for another; nothing is scored, no rule comes
with the plugin, and no past return of a rule is shown. Figures are those of
the last session whose data is whole, not of a session under way. A stock
without a figure does not meet a condition on it, and the page counts those.

Rules are kept in `screens.json` in the data directory, at most 30, each with
its last result. Run again on a later session, a rule tells which stocks came
and went, unless the list is longer than the 100 stocks one answer holds.
The data service is sent the figures and numbers of the rule
and what it is held to: names of boards and industries, or codes, which for a
watchlist rule are the codes on the watchlist. It is never sent the owner's
words, the rule's name or its plan. A run spends no unit; a person may
make 20 a minute. A data service from before screening says so on the page.

The panel reads `GET /api/tradingagents/data?screens=1` and `?screenFields=1`,
and posts `screen_run`, `screen_save`, `screen_rename`, `screen_rerun`,
`screen_remove`, `screen_plan` and `screen_auto` to the same owner-only route.

A saved rule is the owner's strategy. Beside its conditions it may hold three
texts of theirs, each at most 300 characters: why, how they buy and when they
leave. They are shown and given to the assistant, and nothing acts on them.

**每天自动筛选** runs a saved rule by itself once a trading day. It is off until
the owner turns it on, for each rule, on the 选股 page or in the conversation,
where the assistant asks first and turns it on only after a further message.

- The owner chooses when: after the close, from 16:15 Beijing time as soon as
  the service has the day's figures; at a later time that evening; or the next
  morning before the open, over the session before. There is no time during the
  session, for a rule looks at closed sessions.
- It presses 重新筛选, so the result is the same. No model is called and no unit
  spent.
- The system's notification, and a line above the pages, state the session, how
  many stocks the rule found, and how many came and went. By default only when a
  stock came in; it can be every day. Rules due together make one notification.
  Of a list longer than one answer holds only its length is told.
- Figures that are late are waited for, for about four and a half hours, past
  midnight and the next morning too. If they do not come the page says so; an
  older session is never passed off as the day's. On a holiday nothing runs. The
  next morning a holiday cannot be told from figures that are late, so the page
  says that the day has none.
- Some figures, such as the 龙虎榜 and margin balances, come in later than the
  close. Where a result rests on those of an earlier day, the page, the
  notification and the assistant give that day.
- A browser shows the system's notifications only once it was allowed to. Beside a
  daily run, on the page and on its card in the conversation, a button asks.
- DSH must be open. When it was closed at the time, the newest session is caught
  up with after it opens, and is marked 补筛. Sessions before that are not.

The switch is kept with the rule in `screens.json`; `screen-auto-run.json` holds
how far the runs have got and `screen-auto-seen.json` what the owner has seen.
The panel reads `GET ?screenAuto=1` and posts
`{"action":"screen_auto_seen","at"}`.

### Research progress

While a study runs, its card shows each step as it happens: the daily bars and
each kind of evidence that were gathered, each stage starting (including the round of the bull/bear debate),
which role is working and for how long, the tools that role has called (one
line each, expandable to show the call's input) and a short excerpt of what
each role handed in. The list collapses into **研究过程** once the study ends.
It is read from the run receipt and the working role's own session log; it is
shown to the owner only and never sent to the models.

### Horizons

A study is organised by horizon, because the session under way, the short term
and the medium and long term are different questions answered from different
evidence:

| Horizon | Looks ahead | Turns on |
| --- | --- | --- |
| 盘中 `intraday` | the session still under way | the snapshot the study froze: the price against the previous close and the day's range, the indices and breadth at the same moment, read against the confirmed trend |
| 短期 `short` | the coming days to a few weeks | price and volume, money flow, who traded the stock (the list of unusual trading, block trades, margin balances), what the float cost its holders (the estimated chips), news and announcements as catalysts, the market (how many stocks rose, the limit-ups, the turnover, the indices) and the boards the stock moves with, and who holds the stock as last disclosed |
| 中长期 `long` | the coming quarters and beyond | reported results and their trend, valuation, the industry and the company's place in it, who holds the stock and how that moved, announcements that change the business |

Under **设置 → 分析维度** the owner ticks whether the next study looks at the
short term, the long term or both; the short term alone is on by default and one must stay on.
A question that names a horizon (盘中, 日内, 分时; 短线, 短期, 波段; 中长期, 长期,
长线) gets a study of that horizon whatever the setting says. An operator may set a default with `horizons` (for example
`[short]`) on the `tradingagents-terminal` row; the owner's saved choice wins
over it. The choice is fixed when a study is admitted.

盘中 is not a setting. A study of the current day that froze a snapshot of the
session looks at it beside the short term, under a heading of its own, so that
neither is written over by the other; a study of the long term alone leaves the
snapshot out. Without a snapshot (the service offers none, the market is closed,
or the day is a past one) there is no 盘中 section, and a question that asked for
one is answered for the short term and says that the snapshot is missing.

Every request is a study of its own with its own frozen evidence. One made at
10:02 and one made after the close share the date and nothing else: the first
is shown as "2026-12-25 盘中 10:02" in the history, the report and the name of
the exported file, and the conversation is told which is which. The watchlist
measures what the stock did since such a study from the price the study saw.

What it changes:

- Every seat is told the horizons and to keep them apart: a fact that matters
  at one is not an argument at the other.
- The analyst and the researchers name, on each claim, the horizon it speaks
  to. With more than one horizon a reply whose claims name none is refused like any
  other unusable reply: asked once more, then the study stops.
- The research director's summary carries its points under each horizon
  (`views`), with at least one point at every horizon. The report shows, for
  each horizon, what the analyst established there, then the points in favour
  and against.
- A study still concludes no direction: no horizon is summed up as bullish,
  neutral or bearish.

The researchers for and against, the research director and the reviewer
always take part.

### Reading evidence on demand

A study's evidence is gathered once, when it starts, as before: the same
requests, the same cache and the same use of the allowance. What changed is
how much of it is put in front of a seat. Handing every seat everything puts
results in front of a short-term question and board tables in front of a
long-term one, and what does not bear on the question gets in the way.

- **The analyst starts with a base**: the price summary, the valuation, the
  newest reported results and the note on what could not be gathered.
- **The rest is on a shelf**, listed by kind with one line an item: the
  day-by-day prices (`bars`), money flow with its day-by-day table and the trading facts (`flow`),
  the estimated chips (`chip`), the market and the indices (`mkt`), the boards (`brd`), earlier results
  (`fin`), the holders (`hold`), announcements (`notice`) and news (`news`). A line says what an
  item is (a heading, an announcement's title, a headline), not what it says.
- **The analyst reads what the question turns on** with the `ta_evidence`
  tool, by kind or by id. It is asked to read one kind a call, so that the
  owner sees each kind open as the analyst comes to it; a call that names
  several is still answered. A call returns every item of its kind in full, so
  twenty sessions of prices or of money flow are one call and one item, not
  twenty. The tool reads the study's own packet, and the pages its news items
  link to; it is shown to the analyst's preset alone and answers only the
  child that is at work on that study.
- **The page behind a news item** can be opened with the same tool, by the
  item's id (`articles`, up to three a call and six a study). The analyst names
  an item, never an address: only a link the study's own evidence carries, to a
  named public site, is opened, through DSH's web service and its limits. The
  sentences of the page, up to 3,000 characters, are kept with the study as
  the item's `article`: later seats are handed them, the figure check looks in
  them, and the item shows them to you under 分析师读过的原文. A page that
  cannot be opened, or that says no more than the item, is reported to the
  analyst as such. DSH's own `web_fetch` and `web_search` stay closed to every
  seat.
- **Later seats are handed what was read**: the base, plus every item the
  analyst read or cited, and they are told so. An analyst that hands in having
  read nothing more leaves them nothing to go on, so they are then handed the
  whole packet; the study's steps say so.
- **Nothing about the record changes.** The study's evidence, its version, the
  ids a claim may cite and the figure check are those of the whole packet; a
  page that was opened is kept beside the packet, not in it.
  **研究过程** shows what the analyst read, by kind, with a count where an
  item is one board, reporting period, announcement or news item.

A quick study has no analyst and its director is handed everything. So is
every seat of a study from an imported packet, whose items have no kinds. An
operator may set `evidenceReading: all` on the `tradingagents-terminal` row to
have every seat handed everything, as before.

### Research materials

A study gathers its own evidence, so there is no page for this. Through `POST /api/tradingagents/data` the authenticated DSH owner can import a JSON packet (`{"action":"import","packet":…}`, maximum 48,000 bytes), or read the operator-configured `evidenceFile` (`{"action":"sync"}`). For coverage, optionally add a flat `coverage` map such as `{"news":"available","fundamentals":"missing"}`. Absent coverage is undeclared, not measured. Import and sync never start a run. No brokerage or data-vendor credentials are accepted.

The private catalog is saved in the same data directory. The catalog is written atomically and bounded at 128 snapshots. Invalid packets preserve good entries. Duplicate content does not add a snapshot even if its label is changed. A historical duplicate does not change the active snapshot. An operator-configured legacy file can carry extra envelope and item metadata; only the documented fields are projected. Browser imports reject extra fields. New admission and saved packets cannot use a cutoff later than today in Shanghai. A packet that embeds a chart for the requested symbol and date is used as is; otherwise the chart is read through the bar cache. A chart alone never qualifies a run for research.

For an operator who already has a locally authorized daily CSV, configure `legacyChartCsvFile` to its absolute path and put the explicit chart `symbol`, `asOf`, `source` and `adjustment` in `evidenceFile` (omit `chart.bars` in this mode). The CSV uses the old project's `Date,Open,High,Low,Close,Volume` fields; this standalone reader handles plain numeric CSV, not arbitrary legacy output. It sorts by date, rejects duplicate/invalid/out-of-window rows in the normal validator, and does not treat chart bars as research evidence. The browser cannot supply a CSV path.
