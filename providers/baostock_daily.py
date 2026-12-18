"""BaoStock public SDK adapter (manual; no SDK import at startup)."""
from contextlib import redirect_stdout

from provider_contract import ProviderError, exchange_for, validate_window

class DiscardTranscript:
    def write(self, value):
        return len(value)

    def flush(self):
        pass


FIELDS = "date,code,open,high,low,close,volume,tradestatus"


def fetch(symbol: str, start: str, end: str, *, sdk=None) -> list[dict]:
    code = f"{exchange_for(symbol).lower()}.{symbol}"
    validate_window(start, end)
    if sdk is None:
        try:
            import baostock as sdk
        except ImportError:
            raise ProviderError("BaoStock SDK unavailable; install it in the optional environment") from None

    # BaoStock prints connection status to stdout; do not surface raw SDK output.
    with redirect_stdout(DiscardTranscript()):
        try:
            if sdk.login().error_code != "0":
                raise ProviderError("BaoStock login failed")
            try:
                result = sdk.query_history_k_data_plus(
                    code, FIELDS, start_date=start, end_date=end, frequency="d", adjustflag="3"
                )
                if result.error_code != "0":
                    raise ProviderError("BaoStock daily query failed")
                if list(result.fields) != FIELDS.split(","):
                    raise ProviderError("BaoStock returned unexpected daily fields")
                bars = []
                seen = set()
                while result.next():
                    day, row_code, opened, high, low, close, volume, status = result.get_row_data()
                    if row_code != code or not start <= day <= end or day in seen or status not in ("0", "1"):
                        raise ProviderError("BaoStock returned inconsistent daily rows")
                    seen.add(day)
                    if len(seen) > 300:
                        raise ProviderError("BaoStock exceeded the daily row limit")
                    if status == "0":
                        continue  # Documented suspension: not a traded bar.
                    bars.append(dict(date=day, open=float(opened), high=float(high),
                                     low=float(low), close=float(close), volume=int(volume)))
                if result.error_code != "0":
                    raise ProviderError("BaoStock did not finish the daily result")
                return bars
            finally:
                try:
                    sdk.logout()
                except Exception:
                    # A failed logout must not hide the fetched bars or the
                    # original error.
                    pass
        except ProviderError:
            raise
        except Exception:
            raise ProviderError("BaoStock unavailable or returned invalid data") from None
