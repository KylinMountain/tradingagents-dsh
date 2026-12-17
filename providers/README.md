# Optional manual daily chart exporter

This is a source-checkout tool, **not** part of the npm package or run by
the DSH plugin. It never launches research, schedules work, or places orders.
Run manually only with data you are authorized to retrieve, use and store.
Offline tests use injected ordinary SDK responses; no vendor account or
live coverage is verified by these tests.

Use a dedicated virtual environment; only install the provider you intend
to use:

| `--provider` | Setup |
| --- | --- |
| `baostock` | [BaoStock’s Python SDK 0.9.4](https://pypi.org/project/baostock/0.9.4/), installed into the private virtual environment; no app token required. |
| `akshare` | [AKShare’s documented Eastmoney daily endpoint](https://akshare.akfamily.xyz/data/stock/stock_quote.html), with `pip install akshare==1.20.81` in the private environment. |
| `tushare` | [Tushare daily](https://tushare.pro/document/2?doc_id=27) via its documented HTTPS API; no pip dependency. Supply `TUSHARE_TOKEN` only in the command's private environment and use an authorized account with daily-data access. Never paste it into a command argument, file, plugin settings or logs. |

Use the same exporter command for all three; change only `--provider` after
doing its setup. Choose the provider explicitly; the tool never falls back
to another provider. Example for BaoStock:

```sh
python3 -m venv /path/to/private/ta-export-venv
/path/to/private/ta-export-venv/bin/python -m pip install baostock==0.9.4
/path/to/private/ta-export-venv/bin/python providers/export_daily.py \
  --provider baostock --symbol 600000.SH --start 2024-01-01 --end 2024-01-05 \
  --evidence /path/to/private/authorized-evidence.json \
  --output /path/to/private/with-chart.json
```

The existing evidence file must have the same `symbol` and `asOf` as
the command's stock and end date, a `version` of 12–128 ASCII letters,
digits, underscores or hyphens, and 1–50 authorized evidence items. Format
example (placeholder summary, not actual evidence):

```json
{"symbol":"600000.SH","asOf":"2024-01-05","version":"operator-version","items":[{"id":"obs-1","summary":"Replace with your authorized evidence summary."}]}
```

Use one supported Shanghai/Shenzhen A-share stock and 1–300 inclusive
calendar days, ending **before today** in Asia/Shanghai. The exporter reads
only the selected provider's unadjusted daily OHLCV and writes a compact
DSH packet (maximum 48,000 bytes) with a content-derived version. Volume
is in shares. The BaoStock public SDK uses daily frequency, adjustment
flag (3) and omits rows explicitly flagged as suspended. A missing date
does not establish suspension or a holiday; no bars are synthesized or
carried forward, and full window coverage is not claimed. Empty, failed
or inconsistent results do not replace existing output. On success
the tool atomically replaces the distinct output file, never the input.

Only the chart is supplied by this tool. Existing evidence items and
any operator-declared coverage are carried over, not inferred from bars.
Select the resulting JSON in DSH Data Management or configure it as
`evidenceFile` for manual sync. Do not set `legacyChartCsvFile` when
syncing an already-complete chart packet.

Offline tests (no provider SDK required):

```sh
python3 -B -m unittest discover -s providers
python3 -B -m unittest discover -s tests/providers
```
