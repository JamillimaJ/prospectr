"""Rule packs: the audit's rules as versioned data files (FR-FOR-017).

A pack is one YAML file in `rulepacks/`. It names the niches it applies to,
may define text patterns to look for, and lists rules. A rule is a condition
over measured facts plus the words shown when it fires. Adding a niche means
adding a file: no Python changes, and `tests/test_rule_packs.py` checks every
file in the folder.

The engine stays deterministic. A rule either matches the facts or it does not,
and the same facts always produce the same findings.

Condition grammar (YAML):

    when: {fact: html.title, empty: true}
    when: {all: [ {fact: reach.ok, is: true}, {fact: vitals.lcp_ms, gt: 4000} ]}
    when: {any: [...]}        when: {not: {...}}

Operators: is, in, empty, gt, gte, lt, lte. A comparison against a fact that
was never measured is false, so nothing is claimed without a measurement.
"""

import re
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

PACK_DIR = Path(__file__).parent / "rulepacks"
Severity = Literal["critical", "high", "medium", "low"]
Category = Literal["availability", "security", "performance", "mobile", "seo", "conversion"]
_OPERATORS = {"is", "in", "empty", "gt", "gte", "lt", "lte"}
_PLACEHOLDER = re.compile(r"\{([a-z0-9_.]+)(?::([^}]+))?\}")


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Pattern(_Strict):
    """A regular expression searched for across the pages that were read."""

    source: Literal["text", "html", "links"]
    regex: str

    @field_validator("regex")
    @classmethod
    def _compiles(cls, value: str) -> str:
        re.compile(value)
        return value


class Economics(_Strict):
    """Assumed, not measured: the ranges a revenue-leak estimate starts from."""

    monthly_enquiries: tuple[float, float]
    close_rate_pct: tuple[float, float]
    customer_value: tuple[float, float]


class Rule(_Strict):
    id: str = Field(pattern=r"^FOR-\d{3}-[a-z0-9-]+$")
    severity: Severity
    category: Category
    title: str = Field(min_length=4, max_length=80)
    detail: str = Field(min_length=10)
    recommendation: str = Field(min_length=10)
    when: dict[str, Any]
    evidence: list[str] = []
    # A CSS selector whose HTML is captured as proof, and a pattern picking the
    # network requests that matter to this rule.
    dom: str | None = None
    trace: str | None = None
    # Share of web enquiries plausibly lost to this issue: [cautious, hopeful].
    leak: tuple[float, float] | None = None
    # Findings this rule makes redundant when it fires (a niche rule that says
    # the same thing as a core rule, more precisely).
    replaces: list[str] = []

    @field_validator("when")
    @classmethod
    def _valid_condition(cls, value: dict[str, Any]) -> dict[str, Any]:
        _check_condition(value)
        return value

    @field_validator("leak")
    @classmethod
    def _valid_leak(cls, value: tuple[float, float] | None) -> tuple[float, float] | None:
        if value is not None and not (0 <= value[0] <= value[1] <= 1):
            raise ValueError("leak must be [low, high] with 0 <= low <= high <= 1")
        return value


class Pack(_Strict):
    key: str = Field(pattern=r"^[a-z][a-z0-9_]*$")
    name: str
    version: str = Field(pattern=r"^\d{4}\.\d{1,2}\.\d+$")
    # Niche names this pack applies to. "*" means every audit.
    niches: list[str]
    patterns: dict[str, Pattern] = {}
    economics: Economics | None = None
    rules: list[Rule]

    @model_validator(mode="after")
    def _consistent(self) -> "Pack":
        ids = [rule.id for rule in self.rules]
        if len(ids) != len(set(ids)):
            raise ValueError(f"pack {self.key} repeats a rule id")
        for rule in self.rules:
            for name in _facts_in(rule.when):
                if name.startswith("pattern.") and name.removeprefix("pattern.") not in self.patterns:
                    raise ValueError(f"{rule.id} uses {name}, which this pack does not define")
        return self

    @property
    def label(self) -> str:
        return f"{self.key}@{self.version}"

    def applies_to(self, niche: str | None) -> bool:
        return "*" in self.niches or normalise_niche(niche) in self.niches


def normalise_niche(niche: str | None) -> str:
    return re.sub(r"[^a-z0-9]+", "_", (niche or "").strip().lower()).strip("_")


def _check_condition(node: Any) -> None:
    if not isinstance(node, dict) or not node:
        raise ValueError("a condition must be a mapping")
    if "all" in node or "any" in node:
        key = "all" if "all" in node else "any"
        if len(node) != 1 or not isinstance(node[key], list) or not node[key]:
            raise ValueError(f"'{key}' takes a non-empty list and nothing else")
        for child in node[key]:
            _check_condition(child)
    elif "not" in node:
        if len(node) != 1:
            raise ValueError("'not' takes one condition and nothing else")
        _check_condition(node["not"])
    else:
        operators = set(node) - {"fact"}
        if "fact" not in node or len(operators) != 1 or not operators <= _OPERATORS:
            raise ValueError(f"expected a fact and one operator of {sorted(_OPERATORS)}, got {node}")


def _facts_in(node: dict[str, Any]) -> list[str]:
    if "all" in node or "any" in node:
        return [name for child in node.get("all", node.get("any", [])) for name in _facts_in(child)]
    if "not" in node:
        return _facts_in(node["not"])
    return [node["fact"]]


def matches(node: dict[str, Any], facts: dict[str, Any]) -> bool:
    if "all" in node:
        return all(matches(child, facts) for child in node["all"])
    if "any" in node:
        return any(matches(child, facts) for child in node["any"])
    if "not" in node:
        return not matches(node["not"], facts)
    value = facts.get(node["fact"])
    if "empty" in node:
        return (value is None or value in ("", [], {}, 0)) is bool(node["empty"])
    if "is" in node:
        return value is not None and value == node["is"]
    if "in" in node:
        return value is not None and value in node["in"]
    if value is None or isinstance(value, bool) or not isinstance(value, (int, float)):
        return False
    if "gt" in node:
        return bool(value > node["gt"])
    if "gte" in node:
        return bool(value >= node["gte"])
    if "lt" in node:
        return bool(value < node["lt"])
    return bool(value <= node["lte"])


def render(template: str, facts: dict[str, Any]) -> str:
    """Fill {fact} and {fact:format} placeholders from the facts."""

    def fill(match: re.Match[str]) -> str:
        value = facts.get(match.group(1))
        if value is None:
            return "unknown"
        return format(value, match.group(2)) if match.group(2) else str(value)

    return _PLACEHOLDER.sub(fill, template)


def load_pack(path: Path) -> Pack:
    return Pack.model_validate(yaml.safe_load(path.read_text(encoding="utf-8")))


@lru_cache
def all_packs() -> tuple[Pack, ...]:
    packs = tuple(load_pack(path) for path in sorted(PACK_DIR.glob("*.yaml")))
    keys = [pack.key for pack in packs]
    if len(keys) != len(set(keys)):
        raise ValueError("two rule packs share a key")
    if "core" not in keys:
        raise ValueError("the core rule pack is missing")
    # Core first, so it is always evaluated before the niche packs that refine it.
    return tuple(sorted(packs, key=lambda pack: (pack.key != "core", pack.key)))


def packs_for(niche: str | None) -> list[Pack]:
    return [pack for pack in all_packs() if pack.applies_to(niche)]


def version_label(packs: list[Pack]) -> str:
    return "+".join(pack.label for pack in packs)


def known_niches() -> list[dict[str, str]]:
    """Niches that have a pack of their own, for the pickers in the two front ends."""
    return [{"key": pack.key, "name": pack.name} for pack in all_packs() if "*" not in pack.niches]
