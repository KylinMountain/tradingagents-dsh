"""Optional Tushare unadjusted daily bars via its official HTTPS JSON API."""
from datetime import datetime
from decimal import Decimal
import json
import os
import re
from urllib.request import HTTPRedirectHandler, Request, build_opener

from provider_contract import ProviderError, exchange_for, validate_window
from provider_rows import chart_rows


URL = "https://api.tushare.pro"
FIELDS = ("ts_code", "trade_date", "open", "high", "low", "close", "vol")
MAX_RESPONSE_BYTES = 512_000


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise ProviderError("Tushare returned an unexpected redirect; request stopped")


def _post(payload):
    request = Request(
        URL, data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json", "Accept": "application/json"}, method="POST",
    )
    try:
        with build_opener(_NoRedirect()).open(request, timeout=20) as response:
            body = response.read(MAX_RESPONSE_BYTES + 1)
        if len(body) > MAX_RESPONSE_BYTES:
            raise ProviderError("Tushare daily response exceeded the size limit")
        return json.loads(body, parse_float=Decimal)
    except ProviderError:
        raise
    except Exception:
        raise ProviderError("Tushare HTTPS daily request failed") from None


def fetch(symbol, start, end, *, sdk=None):
    exchange = exchange_for(symbol)
    validate_window(start, end)
    token = os.environ.get("TUSHARE_TOKEN", "").strip()
    if not token:
        raise ProviderError("TUSHARE_TOKEN is not set in the operator environment")
    code = f"{symbol}.{exchange}"
    payload = {
        "api_name": "daily", "token": token, "fields": ",".join(FIELDS),
        "params": {"ts_code": code, "start_date": start.replace("-", ""), "end_date": end.replace("-", "")},
    }
    try:
        response = (_post if sdk is None else sdk)(payload)
        if not isinstance(response, dict) or type(response.get("code")) is not int:
            raise ProviderError("Tushare returned an invalid daily response")
        if response["code"] == 2002:
            raise ProviderError("Tushare rejected access; check your token and daily-data permission")
        if response["code"] != 0:
            raise ProviderError("Tushare rejected the daily request; check your token and provider availability")
        data = response["data"]
        fields, items = data["fields"], data["items"]
        if (not isinstance(fields, list) or len(fields) != len(FIELDS)
                or set(fields) != set(FIELDS) or not isinstance(items, list) or len(items) > 300):
            raise ProviderError("Tushare returned unexpected daily response fields")
        rows = []
        for item in items:
            if not isinstance(item, list) or len(item) != len(fields):
                raise ProviderError("Tushare returned an incomplete daily row")
            row = dict(zip(fields, item))
            if row["ts_code"] != code:
                raise ProviderError("Tushare returned a different symbol")
            day = row["trade_date"]
            if not isinstance(day, str) or not re.fullmatch(r"[0-9]{8}", day):
                raise ProviderError("Tushare returned an invalid trading date")
            day = datetime.strptime(day, "%Y%m%d").date().isoformat()
            rows.append((day, *(row[key] for key in FIELDS[2:])))
    except ProviderError:
        raise
    except Exception:
        raise ProviderError("Tushare returned an invalid daily response") from None
    return chart_rows(rows, start, end)
