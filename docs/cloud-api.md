# TradingAgents Cloud API, version 1

This is the contract between the TradingAgents DSH plugin and the TradingAgents
cloud data service. The service is written (Go + SQLite, repository
`tradingagents-cloud`, not deployed yet) and follows this document. Its own notes
on implementation details are in that repository's `docs/API.md`.

The plugin side is already done. It is in `src/host/cloud.mjs` and is tested
against a fake server in `tests/host/cloud.test.mjs`. If you change this
contract, change both.

## 1. Principles

- **One source for users.** The cloud is the plugin's only data source. Users
  install nothing and set nothing up. There is no automatic fallback to any
  other source. When the cloud cannot answer, the plugin says why.
- **Tushare field names.** Market and company data use Tushare's field names,
  units and date formats, so the service can cache Tushare rows and return
  them as they are. Any differences are listed for each endpoint.
- **No look-ahead.** Every per-stock endpoint takes an end date. The service
  never returns rows that were published after that date.
- **Free needs no account.** The free quota is per device, so the plugin works
  the moment it is installed.
- **Paid plans belong to an email account.** The buyer signs in with an
  emailed six-digit code on the purchase page. The plan and its end date
  belong to the account, and keys belong to the account. In the plugin,
  登录 / 恢复购买 with the same email gives that computer a new key of the
  account, so a new computer or a reinstall gets the plan back. There is no
  password. Renewing extends the plan; existing keys keep working.
- **Payment happens on the service only.** The plugin opens the service's
  purchase page. No payment data passes through the plugin.

## 2. Transport

| Item | Rule |
| --- | --- |
| Base URL | `https://<host>` with no path. The plugin calls `<base>/v1/...`. HTTPS only. |
| Plugin setting | `cloudUrl` on the `tradingagents-terminal` row. Before launch it is unset; once the service is live, set `defaultCloudUrl` in `src/host/cloud.mjs`. |
| Methods | `GET` for data and `/v1/account`. `POST /v1/activate` with no body. `POST /v1/login/*` with a JSON body (`Content-Type: application/json`). |
| Dates in requests | `YYYYMMDD` in Asia/Shanghai, the same as Tushare. |
| Time zone | All "day" boundaries (quota, closed bars) are Asia/Shanghai. |
| Timeout | The plugin waits up to 20 s per request. |
| Encoding | UTF-8 JSON. |

### Response envelope

A successful table response uses Tushare's own shape:

```json
{"code":0,"msg":"","data":{"fields":["ts_code","trade_date","open"],"items":[["600519.SH","20260306",1500.0]]}}
```

- `fields` lists the column names. Each `items` row has values in that order.
- Extra fields are allowed and ignored by the plugin. Required fields are
  listed per endpoint.
- Object responses (`/v1/account`, `/v1/activate`, `/v1/login/*`) use
  `{"code":0,"msg":"","data":{...}}`.
- Any non-zero `code` with HTTP 200 is treated as `UNAVAILABLE`.

## 3. Identity and authentication

Every request carries:

| Header | Value |
| --- | --- |
| `X-TA-Device` | A random UUID v4. The plugin makes it on first run and keeps it in its private data directory (`cloud-device.json`). It identifies one installation, not a person. |
| `Authorization` | `Bearer <key>`. Present only when this computer has a key (from 登录 / 恢复购买, a pasted key, or an operator's `cloudKey`). |

Rules:

- **Without a key:** the request is anonymous and uses the free (or, during a
  free period, the promo) quota of that device.
- **With a key:** the key belongs to an account; the request uses the
  account's plan until its end date. Quota and the per-minute rate are
  counted per account, shared by its computers.
- **Keys:** `ta_live_` + 32 base62 characters (the plugin accepts
  `[A-Za-z0-9_-]{16,128}`). Store only the SHA-256. An account may hold
  several keys: one from the first purchase, one per plugin login, and more
  made on the account page. Revoking a key on the account page signs that
  computer out.
- **Devices per account:** 专业版 3. A key used on a new device binds
  it. Pasting a key (`/v1/activate`) on one device too many is refused with
  `DEVICE_LIMIT`; 登录 / 恢复购买 instead frees the device that was used least
  recently, because a buyer who moved computers must not be locked out.
- **Device ids are not secrets.** Never grant paid access on a device id
  alone.
- **Operator key (optional):** an operator may set `cloudKey` on the plugin
  row for a whole deployment. It is used only when this computer has no key of
  its own.

## 4. Plans, quota and rate limits

| Plan id | Name | Who | Stocks per day | Whole-market list | Devices | Price |
| --- | --- | --- | --- | --- | --- | --- |
| `free` | 免费 | any device without a key | 5 per device | no (`PLAN_REQUIRED`) | 1 | free |
| `promo` | 限时免费 | any device without a key, while the free period is on | 50 per device | no | 1 | free |
| `pro` | 专业版 | accounts with a paid plan | 200 per account | yes | 3 | 9.9 元 the first month (尝鲜), then 39.9 元 a month, same quota |

The service owns these numbers (`config/plans.json`) and reports them in
headers and `/v1/account`. Only `pro` is sold for now. A higher plan, `max`
(旗舰版), is held back until there is more content to offer; it is not on the
purchase page, and the plugin shows nothing for it unless an account already
has it, in which case it names it 旗舰版. The plugin names `free`, `promo`, `pro`
and `max` itself and otherwise shows `plan_name`, or the id. During a free period
nobody gets less than the promo allowance, and buying is closed
(`purchasable: false`), so the plugin hides 升级套餐. Devices that used the
service during the free period are marked `early_user` and may get a first
purchase discount (`early_user_discount_percent`).

Counting rules:

- A stock counts once per Shanghai day, the first time any per-stock endpoint
  (`/v1/daily` with `ts_code`, `/v1/daily_basic`, `/v1/moneyflow`,
  `/v1/fina_indicator`, `/v1/anns`, `/v1/news`) is
  called for it. Later calls for the same stock that day are free. One study
  therefore costs one unit, however many endpoints it touches.
- `/v1/stock_basic`, `/v1/account`, `/v1/activate`, `/v1/login/*` and the whole-market list never count.
- A request that returns `NO_DATA` for a stock still counts that stock. Bad
  parameters, unknown stocks and upstream failures do not count.
- The day resets at 00:00 Asia/Shanghai.

Headers on every response:

| Header | Meaning |
| --- | --- |
| `X-TA-Quota-Limit` | Units per day for this device or account. |
| `X-TA-Quota-Remaining` | Units left today, after this request. |
| `X-TA-Quota-Reset` | ISO 8601 time of the next reset. |

Rate limit: at most 60 requests per minute per device without a key and 600
per account with one. Over
the limit, return 429 with `RATE_LIMITED` and `Retry-After` in seconds. This
protects the service; it is not a quota.

## 5. Errors

| HTTP | `code` | When | Plugin behaviour |
| --- | --- | --- | --- |
| 404 | `NO_DATA` | Valid request, nothing in that window (suspended, before listing, no announcements). | Treated as an empty answer, not a failure. |
| 404 | `NOT_ENABLED` | This deployment does not serve the endpoint (announcements and news are off by default; see 6.3 and 6.4). | That kind of evidence is a named gap ("公司公告（云端暂未提供）"); the study runs and the service is not marked down. |
| 401 | `AUTH_FAILED` | Key unknown, revoked, or its account's plan has ended. | Stops the study: "登录已失效", and asks the owner to sign out and in again. Waits 10 minutes before asking again. |
| 403 | `DEVICE_LIMIT` | The key's account already uses its maximum number of devices. Body has `account_url`. | Stops the study and suggests 登录 / 恢复购买, which frees a device. Waits 10 minutes before asking again. |
| 403 | `PLAN_REQUIRED` | The plan does not include this endpoint (whole-market list on `free`). | Shows the upgrade hint. |
| 429 | `QUOTA_EXHAUSTED` | Daily units used up. Body includes `reset_at`. | Stops the study with "今天的免费数据额度已用完" and the upgrade hint. Waits 10 minutes before asking again. |
| 429 | `RATE_LIMITED` | Too many requests. Send `Retry-After`. Also sent (with `Retry-After: 3600`) when one network registers too many new free devices in a day (default 20 per IP); behind a proxy the service must see the real client IP. | Treated as temporarily unavailable. |
| 400 | `BAD_REQUEST` | Invalid parameters. | Treated as unavailable (it would be a plugin bug). |
| 5xx | `UNAVAILABLE` | Upstream or service failure. | Studies that got nothing are refused with "云端数据服务暂时不可用"; studies that got part of it run and say what is missing. |

Sign-in endpoints (section 7) have their own codes. They never mean the data
service is down, and the plugin shows them only in the sign-in form:

| HTTP | `code` | When | Plugin wording |
| --- | --- | --- | --- |
| 400 | `BAD_EMAIL` | Not an email address. | 邮箱格式不对 |
| 400 | `CODE_INVALID` | Wrong or expired code (valid 10 minutes, used once). | 验证码不对或已过期 |
| 429 | `CODE_LOCKED` | 5 wrong tries; a new code is needed. | 验证码输错太多次了，请重新获取 |
| 429 | `CODE_TOO_SOON` | Another code within 60 seconds. `Retry-After: 60`. | 刚发过验证码，请 1 分钟后再试 |
| 429 | `CODE_LIMIT` | Daily number of codes used up. | 今天获取验证码的次数用完了 |
| 503 | `MAIL_FAILED` | The mail could not be sent. | 验证码邮件没发出去 |
| 403 | `PLAN_REQUIRED` | (`/v1/login/verify` only) Signed in, but the account has no current plan, so no key is issued. Body has `upgrade_url`. | 这个邮箱还没有购买套餐 |
| 403 | `DEVICE_LIMIT` | (`/v1/activate` only) A pasted key on one device too many. | 这个账户登录的电脑已经满了 |
| 401 | `AUTH_FAILED` | (`/v1/activate` only) The pasted key is unknown or revoked. | key 没有生效 |
| 429 | `RATE_LIMITED` | Too many requests from one network. | 操作太频繁了 |

Error body: `{"code":"QUOTA_EXHAUSTED","msg":"...","reset_at":"2026-03-10T00:00:00+08:00"}`.
`msg` is for logs only; the plugin shows its own wording.

## 6. Data endpoints

All prices are in yuan (元). All bars are unadjusted (不复权). A study pins the
data it used, so later corrections never change a finished study.

### 6.1 `GET /v1/daily`: daily bars

Mirrors Tushare `daily`, which returns unadjusted prices.

Per stock:

| Param | Required | Meaning |
| --- | --- | --- |
| `ts_code` | yes | `600519.SH` or `000001.SZ`. Shanghai and Shenzhen A shares only. |
| `start_date` | yes | `YYYYMMDD` |
| `end_date` | yes | `YYYYMMDD`. The plugin never asks for more than 3,660 calendar days in one request. |

Whole market (paid plans):

| Param | Required | Meaning |
| --- | --- | --- |
| `trade_date` | yes | `latest` (the latest closed session) or `YYYYMMDD`. |

Fields (all required):

| Field | Type | Unit |
| --- | --- | --- |
| `ts_code` | str | |
| `trade_date` | str | `YYYYMMDD` |
| `open`, `high`, `low`, `close` | float | 元, unadjusted |
| `vol` | float | 手 (100 shares). The plugin multiplies by 100. Excludes after-hours trading, as in Tushare. |
| `amount` | float | 千元 (optional for the plugin) |

Rules:

- Return only closed sessions. A session counts as closed after 16:00 Shanghai
  time (STAR after-hours trading ends at 15:30). Tushare stores daily data
  between 15:00 and 16:00, so run the cache job after that.
- A whole-market response holds exactly one `trade_date`. Leave out suspended
  stocks or send `vol` 0; the plugin skips them.
- No row for a day means no trading that day. Never fill in or carry forward
  bars.
- Rows may come in any order; the plugin sorts them.

Example:

```
GET /v1/daily?ts_code=600519.SH&start_date=20260301&end_date=20260306
X-TA-Device: 3f6c2f0a-8a8e-4f6b-9c39-0d3c1f4b7e21
```
```json
{"code":0,"msg":"","data":{"fields":["ts_code","trade_date","open","high","low","close","vol","amount"],
 "items":[["600519.SH","20260306",1500.0,1520.0,1490.0,1510.5,23456.0,3543210.5],
          ["600519.SH","20260305",1488.0,1505.0,1480.0,1500.0,20000.0,2990000.0]]}}
```

### 6.2 `GET /v1/fina_indicator`: reported results

One row per report period. It is a merge of Tushare `fina_indicator` and `income` for the same
`ts_code` and `end_date`.

| Param | Required | Meaning |
| --- | --- | --- |
| `ts_code` | yes | |
| `end_date` | yes | Research date `YYYYMMDD`. Return only rows with `ann_date` on or before it. |

Fields:

| Field | From | Unit | Required |
| --- | --- | --- | --- |
| `ts_code` | both | | yes |
| `ann_date` | `fina_indicator` | `YYYYMMDD`, the first disclosure | yes |
| `end_date` | both | `YYYYMMDD`, report period end | yes |
| `total_revenue` | `income` | 元 | no |
| `n_income_attr_p` | `income` | 元, net profit attributable to parent | no |
| `or_yoy` | `fina_indicator` | %, revenue year on year | no |
| `netprofit_yoy` | `fina_indicator` | %, attributable net profit year on year | no |
| `eps` | `fina_indicator` | 元, basic | no |
| `roe_waa` | `fina_indicator` | %, weighted average ROE | no |
| `grossprofit_margin` | `fina_indicator` | %, sales gross margin | no |
| `bps` | `fina_indicator` | 元 | no |
| `ocfps` | `fina_indicator` | 元, operating cash flow per share | no |

Rules:

- Newest periods first, at most 12 rows.
- If Tushare has restated a period, return the first disclosure that was
  published on or before `end_date`. Never return a later restatement.
- Send `null` for an unknown value and the plugin leaves it out. Never send 0
  for unknown.

### 6.3 `GET /v1/anns`: announcements

Off by default: announcements will come from a source of our own later.
Until a deployment turns it on, answer 404 with `NOT_ENABLED`.

Mirrors Tushare `anns_d`, which needs its own Tushare permission.

| Param | Required | Meaning |
| --- | --- | --- |
| `ts_code` | yes | |
| `start_date` | yes | `YYYYMMDD` (the plugin asks for 90 days) |
| `end_date` | yes | Research date |

Fields: `ts_code`, `ann_date` (`YYYYMMDD`, required), `title` (required),
`url` (original PDF; used as the stable id), `ann_type` (optional category,
for example 重大事项), `rec_time` (optional). At most 100 rows, newest first.

### 6.4 `GET /v1/news`: news about one stock

Off by default, like 6.3: answer 404 with `NOT_ENABLED` until a deployment
turns it on.

The service does not pass on news items. It gathers public flash news and
per-stock news, matches them to the stock (tagged stock, code or name), and
returns **summaries it writes itself**: one or more events per day, each with a
rewritten title and a short factual summary. Duplicates across sources are
merged. No source names, links or original wording are returned. Items are
kept from the day the deployment turned news on, so older research dates may
answer `NO_DATA`.

| Param | Required | Meaning |
| --- | --- | --- |
| `ts_code` | yes | |
| `start_date` | yes | `YYYYMMDD` (the plugin asks for 30 days) |
| `end_date` | yes | Research date. Only items published on or before the end of that day. |

Fields: `datetime` (`YYYY-MM-DD HH:MM:SS`, the earliest item the event rests
on, required), `title` (required), `content` (optional summary, at most about
200 characters; the plugin keeps 240). The service sends no `src`; the plugin
still accepts it from other deployments. At most 20 rows, newest first. Plain
text. The first request for a stock can take several seconds while summaries
are written; the service answers within about 12 seconds with what is ready.

### 6.5 `GET /v1/daily_basic`: valuation and turnover

Tushare `daily_basic`, same fields and units, one row per trading day.

| Param | Required | Meaning |
| --- | --- | --- |
| `ts_code` | yes | |
| `start_date` | yes | `YYYYMMDD` (the plugin asks for 90 days) |
| `end_date` | yes | Research date. Never a row after it. |

Fields the plugin reads: `ts_code`, `trade_date` (required), and as available
`close`, `turnover_rate`, `turnover_rate_f` (%), `volume_ratio`, `pe`, `pe_ttm`,
`pb`, `ps_ttm`, `dv_ttm` (%), `total_mv`, `circ_mv` (万元). A missing or null
`pe_ttm` means a loss; the plugin says so. Closed days only, as for `/v1/daily`.

The plugin gives the fundamentals, market and macro analysts one line: the
latest day's 市盈率 TTM, 市净率, 市销率 TTM, 股息率, 总市值, 流通市值, 换手率 and
量比, and the range of 市盈率 TTM over the window.

### 6.6 `GET /v1/moneyflow`: money flow by order size

Tushare `moneyflow`, same fields and units, one row per trading day.

| Param | Required | Meaning |
| --- | --- | --- |
| `ts_code` | yes | |
| `start_date` | yes | `YYYYMMDD` (the plugin asks for 45 days, about 20 trading days) |
| `end_date` | yes | Research date. Never a row after it. |

Fields the plugin reads: `ts_code`, `trade_date` (required),
`buy_sm_amount`, `sell_sm_amount`, `buy_md_amount`, `sell_md_amount`,
`buy_lg_amount`, `sell_lg_amount`, `buy_elg_amount`, `sell_elg_amount` and
`net_mf_amount`, all in 万元. Volumes (`*_vol`) may be sent and are ignored.

The plugin gives the smart-money and volume-price analysts one line over the
last 20 trading days: 主力 (large + extra-large) net, each size's net, total
net, the last 5 days' 主力 net, and on how many days 主力 bought more than it
sold.

These two, and `/v1/anns` and `/v1/news`, are optional for the plugin: a 404
`NOT_ENABLED` (or any 404 that is not `NO_DATA`), or 403 `PLAN_REQUIRED`,
becomes a named gap
("估值（云端暂未提供）", "（当前套餐不含）") and does not mark the service as
down. Once offered, they belong to every plan.

### 6.7 `GET /v1/stock_basic`: names for matching questions

Mirrors Tushare `stock_basic` for listed SH and SZ A shares. Fields:
`ts_code`, `name`. This endpoint is free. The plugin calls it at most once a
week. Send `Cache-Control: max-age=86400`.

## 7. Account endpoints

### 7.1 `GET /v1/account`

Returns the plan of the device, or of the key's account when a key is sent.
It does not count against quota.

```json
{"code":0,"msg":"","data":{"plan":"pro","plan_name":"专业版","limit":200,"remaining":180,
 "reset_at":"2026-03-10T00:00:00+08:00","expires_at":"2027-03-09T00:00:00+08:00","key_bound":true,
 "market_list":true,"promo":false,"purchasable":true,"early_user":false,
 "upgrade_url":"https://<host>/upgrade?device=<uuid>","email":"m****@example.com"}}
```

| Field | Meaning | Plugin use |
| --- | --- | --- |
| `plan`, `plan_name` | Plan id (`[a-z0-9_-]{1,40}`) and its Chinese name. | Shown as 当前套餐. |
| `limit`, `remaining`, `reset_at` | Today's units. | Quota bar. |
| `expires_at` | End of the paid plan, or null. | 套餐有效期至. |
| `key_bound` | Whether the key is bound to this device. | Not shown. |
| `market_list` | Whole-market list included. | Not shown; the plugin learns it from `PLAN_REQUIRED`. |
| `promo` | A free period is on. | "现在是限时免费期". |
| `purchasable` | Buying is open (false during a free period or before payment is set up). | Hides 升级套餐 when false. |
| `early_user`, `early_user_discount_percent` | Used the service during the free period; first-purchase discount in percent (present only when configured). | "你是早期用户，第一次购买优惠 N%". |
| `upgrade_url` | Purchase page for this device. | Ignored: the plugin builds `<base>/upgrade?device=` itself and opens nothing else. |
| `email` | Masked account email, only with a key. | 已登录：m****@example.com. |

### 7.2 `POST /v1/activate`

Headers: `Authorization: Bearer <key>` and `X-TA-Device`. For a key pasted
from the purchase result page or the account page. Checks the key, binds it
to the device and answers with the same body as `/v1/account`. Errors:
401 `AUTH_FAILED`, 403 `DEVICE_LIMIT` (with `account_url`). Repeating it for
the same device succeeds. The plugin saves the key only after success.

### 7.3 `POST /v1/login/start`: 登录 / 恢复购买, step 1

```
POST /v1/login/start
Content-Type: application/json
{"email":"me@example.com"}
→ 200 {"code":0,"data":{"sent":true,"expires_in":600}}
```

No `Authorization`. The plugin trims and lower-cases the address. The service
mails a six-digit code valid for 10 minutes, at most one per 60 seconds and a
daily maximum per address, from the company's own domain with SPF and DKIM.
In development only (`APP_ENV=development` and no mail host) the reply also
carries `dev_code`; production never does, and the plugin ignores it.

### 7.4 `POST /v1/login/verify`: 登录 / 恢复购买, step 2

```
POST /v1/login/verify
X-TA-Device: <uuid>
Content-Type: application/json
{"email":"me@example.com","code":"123456"}
→ 200 {"code":0,"data":{ ...same as /v1/account..., "key":"ta_live_…"}}
```

- Returns a **new key** of the account, already bound to this device. The
  plugin saves `{key, email}` (the masked email) in `cloud-key.json` in its
  private data directory and never shows the key.
- If the account has no current plan: 403 `PLAN_REQUIRED` with `upgrade_url`,
  and no key.
- If the account is at its device limit, the least recently used device is
  freed.

There is no logout endpoint. 退出登录 in the plugin deletes the local key; the
key stays on the account until it is revoked on the account page.

### 7.5 Web pages

- `GET /upgrade?device=<uuid>`: purchase page, opened by the plugin's
  升级套餐 link. It is the only path to payment. The buyer signs in with the
  same email code flow (web session cookie), picks a plan and pays.
  `device` is informational; never trust it as proof of anything.
- `GET /upgrade/result?order=<no>`: shows the result. On a first purchase it
  shows a key once and says "回到插件，在设置 → 数据服务用这个邮箱登录，或粘贴这个 key".
  On a renewal it says the existing keys keep working.
- `GET /account`: the buyer's devices and keys; release a device, make or
  revoke a key.

## 8. Caching and freshness (service side)

| Data | Refresh | Cache rule |
| --- | --- | --- |
| Daily bars | Scheduled job after 16:00 on trading days: Tushare `daily` by `trade_date`, the whole market in one call. | Closed days never change. Cache them forever, keyed by `trade_date`. |
| Results | Daily job plus on-demand fill for a stock not yet cached. | Key `(ts_code, end_date, ann_date)`. Keep every disclosure, so the no-look-ahead rule works for past research dates. |
| Announcements | Every 2 hours (Tushare `anns_d` updates every 2 hours). | Key by `url`. |
| News | Public flash feeds every 5 minutes, all day; per-stock search on request (at most every 30 minutes per stock). | Raw items stay on the service, keyed by `(datetime, title)`. Daily summaries per stock are cached; today's is redone at most every 15 minutes when new items arrive. Keep 400 days. |
| Stock list | Daily. | |

Plugin side, for reference:

- The plugin keeps one file per stock of daily bars and only asks for missing
  closed ranges. It leaves the last 3 days open until bars arrive.
- The plugin caches gathered evidence per stock and research date. It reuses
  a past date once every kind was fetched, and refetches after an hour
  otherwise.

Responses may carry `ETag` and `Cache-Control`; the plugin ignores them.

## 9. Payment with Alipay (支付宝)

Payment runs entirely on the service. The plugin only opens `/upgrade`; the
plan lands on the buyer's account, and the plugin gets it by 登录 / 恢复购买
with the same email (or by pasting the key the result page shows). The design keeps the payment channel behind an adapter,
so another channel can be added. Alipay is the first one, under the company's
own merchant account (企业支付宝商户).

### 9.1 Which Alipay product

| Product | API | `product_code` | Use it when |
| --- | --- | --- | --- |
| 电脑网站支付 (desktop website payment) | `alipay.trade.page.pay` | `FAST_INSTANT_TRADE_PAY` (the only value for this product) | The default. The user is on a computer, because the plugin runs in DSH Web, and `/upgrade` opens in their browser. Alipay shows its own checkout page with a QR code and a login option. |
| 当面付 · 扫码 (QR code from a pre-created order) | `alipay.trade.precreate` | `QR_CODE_OFFLINE` | Optional. Use it to show your own QR code on the `/upgrade` page without leaving it. The returned `qr_code` is valid for 2 hours. |

Start with 电脑网站支付. Add 当面付 only if you want the QR code on your own page.
Both are signed in the Alipay Open Platform under the merchant's app and use the
same notification and query flow below.

Common to both:

- Gateway: `https://openapi.alipay.com/gateway.do`.
- Signing: `sign_type=RSA2`, `charset=utf-8`, `format=JSON`, `version=1.0`.
  Business parameters go in `biz_content`.
- Required business parameters: `out_trade_no` (≤64 characters, unique per
  payment, never reused), `total_amount` (元, two decimals, 0.01 to
  100000000), `subject` (no `/ = &`), and `product_code`.
- Set `notify_url` to a fixed HTTPS URL with no redirects. Set `return_url`
  (page payment only) to `/upgrade/result?order=<id>`.
- Use Alipay's official SDK for signing and verifying. Keep the app private key
  and the Alipay public key (or certificates) in the Worker's secrets, never
  in code or in the database.

### 9.2 Order and plan flow

1. **Choose plan.** The user signs in on `/upgrade` (section 7.5) and picks a
   plan. The service creates an `orders` row with `status=created`,
   `out_trade_no = 'TA' + ULID`, `account_id`, `amount`, `plan` and
   `channel=alipay`. An order always belongs to an account.
2. **Create payment.** Call `alipay.trade.page.pay` (redirect the browser to the
   returned form or URL) or `alipay.trade.precreate` (render `qr_code`). Store
   the request and set `status=pending`.
3. **Return page.** `return_url` only shows "支付处理中" and polls
   `/upgrade/result`. Alipay says synchronous returns are unreliable, so never
   grant anything from the return page.
4. **Notification.** Alipay POSTs to `notify_url`. Then:
   1. Verify the signature. Remove `sign` and `sign_type`. URL-decode the
      values, sort by key, join as `k=v` with `&`, base64-decode `sign` and
      verify it with RSA2 and Alipay's public key (or use the SDK's check).
      Reject on failure.
   2. Check the business fields: `out_trade_no` exists, `total_amount` equals
      the order amount, `seller_id` is the merchant's and `app_id` is the
      service's own app. Ignore the notification if any check fails.
   3. Treat only `TRADE_SUCCESS` or `TRADE_FINISHED` as paid.
   4. **Idempotency:** in one transaction, insert into `payment_events` with a
      unique key on `notify_id`, then update the order only if
      `status='pending'` (`UPDATE ... WHERE status='pending'`). A repeated
      notification finds the event and only returns `success`.
   5. When the order becomes `paid`, grant the plan (step 6) in the same
      transaction.
   6. Reply with the plain text `success`, with nothing else, after the
      transaction commits. Any other reply makes Alipay retry: three times
      right away, then after 4 m, 10 m, 10 m, 1 h, 2 h, 6 h and 15 h.
5. **Missed notification.** A scheduled job queries every order still
   `pending` 5 minutes after creation with `alipay.trade.query` (by
   `out_trade_no`). It applies the same "paid" rule and the same idempotent
   update. It closes orders older than 2 hours that are still
   `WAIT_BUYER_PAY` with `alipay.trade.close`, and marks them `closed`.
   Before making a new `out_trade_no` for the same purchase, query the old
   one. If it is paid, do not charge again.
6. **Grant the plan.** Set or extend the account's plan and end date: a
   renewal of the same plan starts where the current one ends; an upgrade
   starts now. If the account has no key yet, make one (section 3), store its
   SHA-256 and show it once on `/upgrade/result`. A renewal makes no new key.
   Devices already using a key of the account get the plan on their next
   request.
7. **Refund.** An admin action calls `alipay.trade.refund` with
   `out_trade_no`, `refund_amount` and an `out_request_no` unique within the
   trade. Retry with the same `out_request_no` and amount after an error;
   Alipay processes one request number once. A `code` of `10000` only means
   accepted: `fund_change=Y` means refunded. Otherwise confirm with
   `alipay.trade.fastpay.refund.query` after more than 5 seconds. Space
   refunds on one trade at least 3 seconds apart. On success, shorten the
   account's plan by the refunded period and record it in `refunds`. Keys
   stay; once the plan has ended they answer `AUTH_FAILED`.
8. **Reconciliation.** Each day, download the bill with
   `alipay.data.dataservice.bill.downloadurl.query` and compare it with
   `orders` and `refunds`.

### 9.3 Tables

The schema is in the service's `internal/store/store.go`. The tables that
carry accounts and payment are:

| Table | Holds |
| --- | --- |
| `devices` | Each `X-TA-Device` seen, first and last use, early-user mark. |
| `users` | Accounts by email (trimmed, lower case), plan and end date. |
| `api_keys` | Keys of an account: SHA-256 only, created, revoked. |
| `key_devices` | Which devices a key is bound to, and when last used (for freeing the least recently used). |
| `email_codes` | Code hash, address, expiry, wrong tries. |
| `sessions` | Web sessions of the purchase and account pages. |
| `usage_units` | One row per day, subject (device or account) and stock. |
| `orders` | `out_trade_no`, account, plan, amount, status, Alipay `trade_no`. |
| `payment_events` | Verified notifications, unique on `notify_id`. |
| `refunds` | `out_request_no`, order, amount, status. |

### 9.4 Payment adapter

Keep channel code behind one interface, so the order and plan logic never
depends on Alipay:

```ts
interface PaymentChannel {
  createPayment(order: Order, kind: 'page_pay'|'precreate'): Promise<{redirect?: string; qrCode?: string}>
  verifyNotification(form: URLSearchParams): Promise<{outTradeNo: string; channelTradeNo: string;
    amountCents: number; paid: boolean; eventId: string} | null>   // null: invalid, ignore
  acknowledge(): Response                                          // Alipay: text 'success'
  query(outTradeNo: string): Promise<'pending'|'paid'|'closed'>
  close(outTradeNo: string): Promise<void>
  refund(outTradeNo: string, outRequestNo: string, amountCents: number): Promise<'refunded'|'pending'|'failed'>
}
```

## 10. Plugin behaviour summary

- **Gathering a study:** bars first through the cache, then results,
  announcements and news. If the quota is spent, the sign-in expired or the
  account is at its device limit, the plugin refuses the study with the
  reason. If the service is down and nothing came back, it refuses the study.
  If part came back, it runs the study, notes 云端数据服务暂时不可用 in the
  progress list and names the gaps.
- **设置 → 数据服务:** the plan, the units left today as a bar, the plan's end
  date, the free-period line, an early-user discount line, and 升级套餐 (only
  when `purchasable` is not false; only `<base>/upgrade?...` over HTTPS is
  opened). Without a key: 登录 / 恢复购买 (email → 获取验证码 → 6-digit code →
  登录, with a 60-second resend timer and 换个邮箱) and a folded 有 key？直接粘贴.
  With a key: 已登录 and the masked email, and 退出登录.
- **Stored on the computer:** `cloud-device.json` (device id) and
  `cloud-key.json` (`{key, email}`), in the private data directory. The key is
  never shown again.
- **Operator key:** an operator may set `cloudKey` in the profile; it is used
  only when this computer has no key of its own.

## Sources

- Alipay, 电脑网站支付快速接入 (`alipay.trade.page.pay`, `FAST_INSTANT_TRADE_PAY`, gateway, return versus notify, follow-up APIs): https://opendocs.alipay.com/open/270/105899
- Alipay, 统一收单线下交易预创建接口 (`alipay.trade.precreate`, `QR_CODE_OFFLINE`, `qr_code` valid 2 hours): https://opendocs.alipay.com/open/8ad49e4a_alipay.trade.precreate
- Alipay, 异步通知说明 (parameters, RSA2 verification, `success`, retry schedule, `trade_status`): https://opendocs.alipay.com/open/194/103296
- Alipay, 统一收单交易查询接口 (`alipay.trade.query`): https://opendocs.alipay.com/open/02ekfq
- Alipay, 统一收单交易退款接口 (`alipay.trade.refund`, `out_request_no`, `fund_change`): https://opendocs.alipay.com/open/02ekfs
- Alipay, 统一收单交易退款查询接口: https://opendocs.alipay.com/open/064jhm
- Tushare `daily` (unadjusted, `vol` in 手, `amount` in 千元, stored 15:00 to 16:00): https://tushare.pro/document/2?doc_id=27
- Tushare `fina_indicator`: https://tushare.pro/document/2?doc_id=79
- Tushare `income`: https://tushare.pro/document/2?doc_id=33
- Tushare `anns_d` (updated every 2 hours, separate permission): https://tushare.pro/document/2?doc_id=176
