"""Pull the facts the rules need out of a page's HTML. Standard library only."""

import json
import re
from dataclasses import dataclass, field
from html.parser import HTMLParser
from typing import Any
from urllib.parse import urljoin, urlsplit


@dataclass
class HtmlFacts:
    title: str = ""
    meta: dict[str, str] = field(default_factory=dict)
    links: list[str] = field(default_factory=list)
    scripts: list[str] = field(default_factory=list)
    stylesheets: list[str] = field(default_factory=list)
    images: list[str] = field(default_factory=list)
    iframes: list[str] = field(default_factory=list)
    forms: int = 0
    inline_script: str = ""
    json_ld_types: list[str] = field(default_factory=list)
    generator: str = ""
    # Words a visitor can read, for the rule packs' text patterns.
    text: str = ""

    @property
    def tel_links(self) -> list[str]:
        return [h for h in self.links if h.lower().startswith("tel:")]

    def internal_links(self, base_url: str) -> list[str]:
        host = urlsplit(base_url).hostname
        seen: dict[str, None] = {}
        for href in self.links:
            if href.startswith(("#", "mailto:", "tel:", "javascript:", "data:")):
                continue
            absolute = urljoin(base_url, href).split("#")[0]
            parts = urlsplit(absolute)
            if parts.scheme in ("http", "https") and parts.hostname == host:
                seen.setdefault(absolute, None)
        return list(seen)


MAX_TEXT = 60_000
# Their contents are code or fallbacks, not something a visitor reads.
_UNREAD_TAGS = {"script", "style", "noscript", "template"}


class _Parser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.facts = HtmlFacts()
        self._in: str | None = None
        self._buffer: list[str] = []
        self._hidden = 0
        self._text: list[str] = []
        self._text_size = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        a = {k: (v or "") for k, v in attrs}
        f = self.facts
        if tag in _UNREAD_TAGS:
            self._hidden += 1
        if tag == "title":
            self._in, self._buffer = "title", []
        elif tag == "meta":
            name = (a.get("name") or a.get("property") or "").lower()
            if name:
                f.meta[name] = a.get("content", "")
            if name == "generator":
                f.generator = a.get("content", "")
        elif tag == "a" and a.get("href"):
            f.links.append(a["href"].strip())
        elif tag == "script":
            if a.get("src"):
                f.scripts.append(a["src"])
            elif a.get("type", "").lower() == "application/ld+json":
                self._in, self._buffer = "jsonld", []
            else:
                self._in, self._buffer = "script", []
        elif tag == "link" and "stylesheet" in a.get("rel", "").lower() and a.get("href"):
            f.stylesheets.append(a["href"])
        elif tag == "img" and a.get("src"):
            f.images.append(a["src"])
        elif tag == "iframe" and a.get("src"):
            f.iframes.append(a["src"])
        elif tag == "form":
            f.forms += 1

    def handle_data(self, data: str) -> None:
        if self._in:
            self._buffer.append(data)
        elif not self._hidden and self._text_size < MAX_TEXT and data.strip():
            self._text.append(data.strip())
            self._text_size += len(data)

    def handle_endtag(self, tag: str) -> None:
        if tag in _UNREAD_TAGS and self._hidden:
            self._hidden -= 1
        if self._in == "title" and tag == "title":
            self.facts.title = " ".join("".join(self._buffer).split())
        elif self._in == "jsonld" and tag == "script":
            self.facts.json_ld_types.extend(_json_ld_types("".join(self._buffer)))
        elif self._in == "script" and tag == "script":
            # Enough inline script to fingerprint tags, without hoarding megabytes.
            if len(self.facts.inline_script) < 200_000:
                self.facts.inline_script += "".join(self._buffer)[:50_000]
        else:
            return
        self._in = None


def _json_ld_types(raw: str) -> list[str]:
    try:
        data = json.loads(raw)
    except ValueError:
        return []
    found: list[str] = []

    def walk(node: Any) -> None:
        if isinstance(node, dict):
            kind = node.get("@type")
            if isinstance(kind, str):
                found.append(kind)
            elif isinstance(kind, list):
                found.extend(str(k) for k in kind)
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for item in node:
                walk(item)

    walk(data)
    return found


def parse_html(html: str) -> HtmlFacts:
    parser = _Parser()
    try:
        parser.feed(html)
        parser.close()
    except Exception:  # noqa: S110 - malformed markup still yields the facts seen so far
        pass
    parser.facts.text = " ".join(parser._text)[:MAX_TEXT]
    return parser.facts


# Technology fingerprints (FR-FOR-006). Each pattern is searched in the HTML source.
_FINGERPRINTS: list[tuple[str, str, str]] = [
    ("WordPress", "cms", r"wp-content/|wp-includes/"),
    ("Wix", "cms", r"static\.wixstatic\.com|wix\.com/"),
    ("Squarespace", "cms", r"squarespace\.com|static1\.squarespace"),
    ("Shopify", "ecommerce", r"cdn\.shopify\.com|myshopify\.com"),
    ("GoDaddy Website Builder", "cms", r"img1\.wsimg\.com|godaddy\.com/website"),
    ("Webflow", "cms", r"assets\.website-files\.com|webflow\.(com|io)"),
    ("Weebly", "cms", r"weebly\.com|editmysite\.com"),
    ("WooCommerce", "ecommerce", r"woocommerce"),
    ("jQuery", "library", r"jquery[.-]?(\d+\.\d+(?:\.\d+)?)?(?:\.min)?\.js"),
    ("React", "framework", r"react(?:-dom)?(?:\.production)?(?:\.min)?\.js|__NEXT_DATA__"),
    ("Google Analytics", "analytics", r"google-analytics\.com|gtag/js\?id=G-|gtag\('config', ?'G-"),
    ("Google Tag Manager", "analytics", r"googletagmanager\.com/gtm\.js"),
    ("Google Ads", "ads", r"gtag/js\?id=AW-|googleadservices\.com|'AW-\d+"),
    ("Meta Pixel", "ads", r"connect\.facebook\.net/[^\"']+/fbevents\.js|fbq\("),
    ("Calendly", "booking", r"calendly\.com"),
    ("Acuity Scheduling", "booking", r"acuityscheduling\.com|squarespacescheduling\.com"),
    ("Zocdoc", "booking", r"zocdoc\.com"),
    ("NexHealth", "booking", r"nexhealth\.com"),
    ("LocalMed", "booking", r"localmed\.com"),
    ("Mindbody", "booking", r"mindbodyonline\.com|healcode\.com"),
    ("Glofox", "booking", r"glofox\.com"),
    ("Stripe", "payments", r"js\.stripe\.com"),
    ("Intercom", "chat", r"widget\.intercom\.io"),
    ("Tawk.to", "chat", r"embed\.tawk\.to"),
]


def fingerprint(html: str, generator: str) -> list[dict[str, str]]:
    stack: list[dict[str, str]] = []
    for name, category, pattern in _FINGERPRINTS:
        match = re.search(pattern, html, re.IGNORECASE)
        if not match:
            continue
        entry = {"name": name, "category": category}
        if name == "jQuery" and match.group(1):
            entry["version"] = match.group(1)
        stack.append(entry)
    if generator and not any(s["name"].lower() in generator.lower() for s in stack):
        stack.append({"name": generator[:60], "category": "generator"})
    return stack
