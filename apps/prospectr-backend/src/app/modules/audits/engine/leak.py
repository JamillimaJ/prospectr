"""Revenue-leak estimate (FR-AUD-004), always a range with its assumptions (FR-CMPL-005).

Nothing here is measured from outside a business, and the output never pretends
otherwise. The estimate multiplies four ranges:

    enquiries a month  x  share lost to the issues found  x  close rate  x  value of a customer

The first, third and fourth come from the business (an operator types them in)
or, failing that, from the assumed ranges in the rule pack. The second comes
from the findings: each rule states the share of enquiries it plausibly costs,
as [cautious, hopeful], and shares combine as independent losses so they can
never add up to more than everything.

Every figure that went in is returned next to the result, in words, so a report
can show its working.
"""

from typing import Any

from app.modules.audits.engine.packs import Economics, Pack

INPUT_KEYS = ("monthly_enquiries", "close_rate_pct", "customer_value")


def _combined(shares: list[float]) -> float:
    kept = 1.0
    for share in shares:
        kept *= 1 - share
    return 1 - kept


def _round(value: float) -> int:
    """Two significant figures: an estimate this soft has no business showing more."""
    if value < 10:
        return round(value)
    magnitude = 10 ** (len(str(int(value))) - 2)
    return int(round(value / magnitude) * magnitude)


def economics_for(packs: list[Pack]) -> Economics | None:
    """The most specific pack's assumptions: a niche pack's beat the core pack's."""
    for pack in reversed(packs):
        if pack.economics is not None:
            return pack.economics
    return None


def estimate(
    leaks: list[tuple[float, float]],
    packs: list[Pack],
    inputs: dict[str, Any] | None,
    currency: str = "USD",
) -> dict[str, Any] | None:
    """Return the monthly range, or None when no finding carries a leak share."""
    economics = economics_for(packs)
    if not leaks or economics is None:
        return None
    inputs = {k: v for k, v in (inputs or {}).items() if k in INPUT_KEYS and v is not None}
    ranges: dict[str, tuple[float, float]] = {}
    for key in INPUT_KEYS:
        ranges[key] = (float(inputs[key]),) * 2 if key in inputs else getattr(economics, key)

    share_low, share_high = _combined([low for low, _ in leaks]), _combined([high for _, high in leaks])
    low = (
        ranges["monthly_enquiries"][0]
        * share_low
        * ranges["close_rate_pct"][0]
        / 100
        * ranges["customer_value"][0]
    )
    high = (
        ranges["monthly_enquiries"][1]
        * share_high
        * ranges["close_rate_pct"][1]
        / 100
        * ranges["customer_value"][1]
    )

    def describe(key: str, label: str, unit: str = "") -> str:
        a, b = ranges[key]
        value = f"{a:g}{unit}" if a == b else f"{a:g} to {b:g}{unit}"
        origin = "entered for this business" if key in inputs else "assumed, not measured"
        return f"{label}: {value} ({origin})"

    return {
        "currency": currency,
        "monthly_low": _round(low),
        "monthly_high": _round(high),
        "share_low_pct": round(share_low * 100, 1),
        "share_high_pct": round(share_high * 100, 1),
        "basis": "operator inputs" if len(inputs) == len(INPUT_KEYS) else "assumed ranges",
        "inputs": inputs,
        "assumptions": [
            describe("monthly_enquiries", "Enquiries a month the site could receive"),
            describe("close_rate_pct", "Share of enquiries that become customers", "%"),
            describe("customer_value", f"Value of one new customer, in {currency}"),
            f"Share of enquiries lost to the {len(leaks)} issue(s) counted: "
            f"{share_low * 100:.0f}% to {share_high * 100:.0f}% "
            "(an assumption attached to each check, not a measurement)",
            "This is an estimate for discussion. It is not a measurement of this business's revenue.",
        ],
    }
