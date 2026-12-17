"""Optional AKShare/Eastmoney unadjusted A-share daily bars."""
from importlib import import_module

from provider_contract import ProviderError, exchange_for, validate_window
from provider_rows import chart_rows


def fetch(symbol, start, end, *, sdk=None):
    exchange_for(symbol)
    validate_window(start, end)
    if sdk is None:
        try:
            sdk = import_module("akshare")
        except ImportError:
            raise ProviderError("AKShare is optional; install akshare==1.20.81 in a virtual environment") from None
    endpoint = getattr(sdk, "stock_zh_a_hist_em", None)
    if not callable(endpoint):
        raise ProviderError("AKShare does not expose stock_zh_a_hist_em; use the documented SDK version")
    try:
        result = endpoint(
            symbol=symbol, period="daily", start_date=start.replace("-", ""),
            end_date=end.replace("-", ""), adjust="",
        ).to_dict(orient="records")
        rows = []
        for row in result:
            if row["股票代码"] != symbol:
                raise ProviderError("AKShare returned a different symbol")
            rows.append(tuple(row[key] for key in ("日期", "开盘", "最高", "最低", "收盘", "成交量")))
    except ProviderError:
        raise
    except Exception:
        raise ProviderError("AKShare daily request or response failed; retry later or check provider availability") from None
    return chart_rows(rows, start, end)
