"""Normalize provider prices and lots into bounded OHLCV records."""
from decimal import Decimal, InvalidOperation
import math
from provider_contract import ProviderError, iso_day


def chart_rows(rows, start, end):
    seen = set()
    result = []
    for day, opening, high, low, close, lots in rows:
        day = str(day)
        iso_day(day)
        if not start <= day <= end or day in seen:
            raise ProviderError("provider returned a duplicate or out-of-window trading date")
        seen.add(day)
        vals = (opening, high, low, close, lots)
        try:
            if any(isinstance(value, bool) for value in vals):
                raise ValueError()
            opening, high, low, close = (float(value) for value in vals[:4])
            volume_lots = Decimal(str(lots))
            if not volume_lots.is_finite():
                raise ValueError()
            # Shift by two places exactly without context-dependent rounding.
            sign, digits, exponent = volume_lots.as_tuple()
            shares = Decimal((sign, digits, exponent + 2))
        except (TypeError, ValueError, OverflowError, InvalidOperation):
            raise ProviderError("provider returned invalid OHLCV numbers") from None
        if (not all(map(math.isfinite, (opening, high, low, close)))
                or low <= 0 or low > min(opening, close)
                or high < max(opening, close) or not 0 <= shares <= 2**53 - 1
                or shares != shares.to_integral_value()):
            raise ProviderError("provider returned inconsistent OHLCV values")
        result.append(dict(date=day, open=opening, high=high, low=low, close=close, volume=int(shares)))
    if not result:
        raise ProviderError("provider returned no daily bars for the selected window")
    return sorted(result, key=lambda row: row["date"])
