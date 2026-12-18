# TradingAgents Cloud API, version 1

This is the contract between the TradingAgents DSH plugin and the TradingAgents
cloud data service. The service is not built yet. Implement it to this document,
for example as a Cloudflare Worker with a database and a scheduled job.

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
- **Payment happens on the service only.** The plugin opens the service's
  purchase page and accepts a key afterwards. No payment data passes through
  the plugin.

## 2. Transport

| Item | Rule |
| --- | --- |
| Base URL | `https://<host>` with no path. The plugin calls `<base>/v1/...`. HTTPS only. |
| Plugin setting | `cloudUrl` on the `tradingagents-terminal` row. Before launch it is unset; once the service is live, set `defaultCloudUrl` in `src/host/cloud.mjs`. |
| Methods | `GET` for data, `POST` for `/v1/activate`. No request body. |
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
- Object responses (`/v1/account`, `/v1/activate`) use
  `{"code":0,"msg":"","data":{...}}`.
- Any non-zero `code` with HTTP 200 is treated as `UNAVAILABLE`.

## 3. Identity and authentication

Every request carries:

| Header | Value |
| --- | --- |
| `X-TA-Device` | A random UUID v4. The plugin makes it on first run and keeps it in its private data directory (`cloud-device.json`). It identifies one installation, not a person. |
| `Authorization` | `Bearer <key>`. Present only when the owner has a key. |

Rules:

- **Without a key:** the request is anonymous and uses the free quota of that
  device.
- **With a key:** the request uses the key's plan. The service records which
  devices use a key (see `/v1/activate`).
- **Key format:** `[A-Za-z0-9_-]{16,128}`. Recommended:
  `ta_live_` + 32 random base62 characters. Store only its SHA-256 on the
  service. Show it once, on the purchase success page and in the order e-mail
  if one is sent.
- **Device ids are not secrets.** Never grant paid access on a device id
  alone.

## 4. Plans, quota and rate limits

| Plan | Who | Stocks per day | Whole-market list (`/v1/daily?trade_date=`) |
| --- | --- | --- | --- |
| `free` | any device, no key | 5 distinct `ts_code` per device | not included (`PLAN_REQUIRED`) |
| `pro` | key holders | 200 distinct `ts_code` per key | included |

The numbers are defaults; the service owns them and reports them in headers
and `/v1/account`.

Counting rules:

- A stock counts once per Shanghai day, the first time any per-stock endpoint
  (`/v1/daily` with `ts_code`, `/v1/fina_indicator`, `/v1/anns`, `/v1/news`) is
  called for it. Later calls for the same stock that day are free. One study
  therefore costs one unit, however many endpoints it touches.
- `/v1/stock_basic`, `/v1/account` and `/v1/activate` never count.
- A request that returns `NO_DATA` for a stock still counts that stock.
- The day resets at 00:00 Asia/Shanghai.

Headers on every response:

| Header | Meaning |
| --- | --- |
| `X-TA-Quota-Limit` | Units per day for this device or key. |
| `X-TA-Quota-Remaining` | Units left today, after this request. |
| `X-TA-Quota-Reset` | ISO 8601 time of the next reset. |

Rate limit: at most 60 requests per minute per device and 600 per key. Over
the limit, return 429 with `RATE_LIMITED` and `Retry-After` in seconds. This
protects the service; it is not a quota.

## 5. Errors

| HTTP | `code` | When | Plugin behaviour |
| --- | --- | --- | --- |
| 404 | `NO_DATA` | Valid request, nothing in that window (suspended, before listing, no announcements). | Treated as an empty answer, not a failure. |
| 401 | `AUTH_FAILED` | Key unknown, revoked or expired. | Stops the study: "云端没有接受设置里的 cloudKey". Waits 10 minutes before asking again. |
| 403 | `PLAN_REQUIRED` | The plan does not include this endpoint (whole-market list on `free`). | Shows the upgrade hint. |
| 429 | `QUOTA_EXHAUSTED` | Daily units used up. Body includes `reset_at`. | Stops the study with "今天的免费数据额度已用完" and the upgrade hint. Waits 10 minutes before asking again. |
| 429 | `RATE_LIMITED` | Too many requests. Send `Retry-After`. | Treated as temporarily unavailable. |
| 400 | `BAD_REQUEST` | Invalid parameters. | Treated as unavailable (it would be a plugin bug). |
| 5xx | `UNAVAILABLE` | Upstream or service failure. | Studies that got nothing are refused with "云端数据服务暂时不可用"; studies that got part of it run and say what is missing. |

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

Tushare `news` cannot filter by stock. The service filters it: it matches the
stock's code or name in `title` and `content` from Tushare `news` (sources such
as `cls`, `eastmoney`, `10jqka`) and `major_news`, and drops duplicates.

| Param | Required | Meaning |
| --- | --- | --- |
| `ts_code` | yes | |
| `start_date` | yes | `YYYYMMDD` (the plugin asks for 30 days) |
| `end_date` | yes | Research date. Only items published on or before the end of that day. |

Fields: `datetime` (`YYYY-MM-DD HH:MM:SS`, required), `title` (required),
`content` (optional; the plugin keeps 240 characters), `src` (optional source
name). At most 20 rows, newest first. Strip HTML.

### 6.5 `GET /v1/stock_basic`: names for matching questions

Mirrors Tushare `stock_basic` for listed SH and SZ A shares. Fields:
`ts_code`, `name`. This endpoint is free. The plugin calls it at most once a
week. Send `Cache-Control: max-age=86400`.

## 7. Account endpoints

### 7.1 `GET /v1/account`

Returns the plan of the device, or of the key when one is sent. It does not count against quota.

```json
{"code":0,"msg":"","data":{"plan":"free","limit":5,"remaining":3,
 "reset_at":"2026-03-10T00:00:00+08:00","expires_at":null,"key_bound":false}}
```

`plan` uses `[a-z0-9_-]{1,40}`. The plugin knows `free` (免费) and `pro` (专业版)
and shows any other plan by its id. `expires_at` applies only to key plans.

### 7.2 `POST /v1/activate`

Headers: `Authorization: Bearer <key>` and `X-TA-Device`. Checks the key and
binds it to the device.

- Unknown, revoked or expired key: 401 `AUTH_FAILED`. The plugin does not save
  it.
- Valid key: record `(key, device)` and return the same body as `/v1/account`
  for that key. The plugin then saves the key locally.
- A key may be bound to at most 3 devices. A fourth activation returns 403
  with `DEVICE_LIMIT`; the plugin shows it as a refused key. Let the buyer
  release devices on the service's account page.
- Repeating an activation for the same device is a no-op that succeeds.

### 7.3 `GET /upgrade?device=<uuid>`: purchase page (web)

The plugin's 升级套餐 link opens this page in the user's browser. It is the
only path to payment. The page shows the plans, the order form and the result.
The `device` parameter is a convenience, so the new key can be offered for
binding to that device. Never trust it as proof of anything.

## 8. Caching and freshness (service side)

| Data | Refresh | Cache rule |
| --- | --- | --- |
| Daily bars | Scheduled job after 16:00 on trading days: Tushare `daily` by `trade_date`, the whole market in one call. | Closed days never change. Cache them forever, keyed by `trade_date`. |
| Results | Daily job plus on-demand fill for a stock not yet cached. | Key `(ts_code, end_date, ann_date)`. Keep every disclosure, so the no-look-ahead rule works for past research dates. |
| Announcements | Every 2 hours (Tushare `anns_d` updates every 2 hours). | Key by `url`. |
| News | Every 30 minutes during trading days. | Key by `(datetime, title)`. Keep 400 days. |
| Stock list | Daily. | |

Plugin side, for reference:

- The plugin keeps one file per stock of daily bars and only asks for missing
  closed ranges. It leaves the last 3 days open until bars arrive.
- The plugin caches gathered evidence per stock and research date. It reuses
  a past date once every kind was fetched, and refetches after an hour
  otherwise.

Responses may carry `ETag` and `Cache-Control`; the plugin ignores them.

## 9. Payment with Alipay (支付宝)

Payment runs entirely on the service. The plugin only opens `/upgrade` and
later receives a key. The design keeps the payment channel behind an adapter,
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

### 9.2 Order and key flow

1. **Choose plan.** The user picks a plan on `/upgrade`. The service creates
   an `orders` row with `status=created`, `out_trade_no = 'TA' + ULID`,
   `amount`, `plan`, `device_id` from the query (informational only) and
   `channel=alipay`.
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
   5. When the order becomes `paid`, issue the key (step 6) in the same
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
6. **Issue the key.** Generate the key (section 3) and store only its SHA-256
   in `api_keys` with the plan and `expires_at`. Link it to the order, and
   pre-bind `device_id` if the order carried one. Show the key once on
   `/upgrade/result`, with a copy button and the text "在插件的数据管理 →
   数据服务里粘贴这个 key".
7. **Refund.** An admin action calls `alipay.trade.refund` with
   `out_trade_no`, `refund_amount` and an `out_request_no` unique within the
   trade. Retry with the same `out_request_no` and amount after an error;
   Alipay processes one request number once. A `code` of `10000` only means
   accepted: `fund_change=Y` means refunded. Otherwise confirm with
   `alipay.trade.fastpay.refund.query` after more than 5 seconds. Space
   refunds on one trade at least 3 seconds apart. On success, revoke the key
   (or shorten it, for a partial refund) and record it in `refunds`.
8. **Reconciliation.** Each day, download the bill with
   `alipay.data.dataservice.bill.downloadurl.query` and compare it with
   `orders` and `refunds`.

### 9.3 Tables

```sql
CREATE TABLE plans (
  id TEXT PRIMARY KEY,                 -- 'free', 'pro'
  daily_units INTEGER NOT NULL,
  market_list INTEGER NOT NULL,        -- 1 if whole-market list is included
  price_cents INTEGER,                 -- NULL for free
  period_days INTEGER                  -- key validity per purchase
);
CREATE TABLE devices (
  id TEXT PRIMARY KEY,                 -- X-TA-Device
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL
);
CREATE TABLE api_keys (
  id TEXT PRIMARY KEY,
  key_sha256 TEXT NOT NULL UNIQUE,     -- never the key itself
  plan_id TEXT NOT NULL REFERENCES plans(id),
  status TEXT NOT NULL,                -- active | revoked
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE key_devices (
  key_id TEXT NOT NULL REFERENCES api_keys(id),
  device_id TEXT NOT NULL REFERENCES devices(id),
  bound_at TEXT NOT NULL,
  PRIMARY KEY (key_id, device_id)
);
CREATE TABLE usage_daily (
  day TEXT NOT NULL,                   -- Asia/Shanghai YYYY-MM-DD
  subject TEXT NOT NULL,               -- 'device:<id>' or 'key:<id>'
  ts_code TEXT NOT NULL,
  PRIMARY KEY (day, subject, ts_code)  -- one unit per stock per day
);
CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  out_trade_no TEXT NOT NULL UNIQUE,
  channel TEXT NOT NULL,               -- 'alipay'
  product TEXT NOT NULL,               -- 'page_pay' | 'precreate'
  plan_id TEXT NOT NULL REFERENCES plans(id),
  amount_cents INTEGER NOT NULL,
  device_id TEXT,                      -- informational, from /upgrade
  status TEXT NOT NULL,                -- created | pending | paid | closed | refunded
  channel_trade_no TEXT,               -- Alipay trade_no
  key_id TEXT REFERENCES api_keys(id),
  created_at TEXT NOT NULL,
  paid_at TEXT
);
CREATE TABLE payment_events (
  notify_id TEXT PRIMARY KEY,          -- idempotency for notifications
  out_trade_no TEXT NOT NULL,
  trade_status TEXT NOT NULL,
  total_amount TEXT NOT NULL,
  raw TEXT NOT NULL,                   -- verified parameters, for audit
  received_at TEXT NOT NULL
);
CREATE TABLE refunds (
  out_request_no TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL,                -- requested | refunded | failed
  created_at TEXT NOT NULL,
  confirmed_at TEXT
);
```

### 9.4 Payment adapter

Keep channel code behind one interface, so the key and order logic never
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
  announcements and news. If quota or the key fails, the plugin refuses the
  study with the reason. If the service is down and nothing came back, it
  refuses the study. If part came back, it runs the study, notes 云端数据服务暂时不可用
  in the progress list and names the gaps.
- **Data Management:** shows the plan, the units left today, the key's expiry,
  an 升级套餐 link (only `<base>/upgrade?...` over HTTPS is opened), a field to
  paste a key (checked with `/v1/activate` before it is saved) and a button to
  remove it. The key is stored in the private data directory and never shown
  again.
- **Operator default key:** an operator may set `cloudKey` in the profile; a
  key saved by the owner takes precedence.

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
- Tushare `news` (no stock filter): https://tushare.pro/document/2?doc_id=143
