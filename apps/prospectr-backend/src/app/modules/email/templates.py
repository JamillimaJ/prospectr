"""Every email the platform sends, as plain functions returning (subject, html, text).

Templates take values, never database rows, so each one can be rendered and
read in a test. Anything a person typed is escaped before it reaches HTML.
"""

from collections.abc import Callable
from html import escape
from typing import Any

Rendered = tuple[str, str, str]

# Who may be emailed even when their address is on the suppression list.
# Sign-in and security mail is not marketing: an invited teammate must get it.
CATEGORIES = {
    "invite": "account",
    "new_device": "security",
    "break_glass": "security",
    "inquiry_received": "reply",
    "inquiry_notify": "ops",
    "audit_report": "report",
    "dead_letter": "ops",
    "audit_anchor": "ops",
    "test": "ops",
}


def _layout(
    brand: dict[str, Any], heading: str, paragraphs: list[str], button: tuple[str, str] | None, footer: str
) -> tuple[str, str]:
    name = escape(brand.get("name") or "Company X")
    colour = brand.get("primary_color") or "#0f766e"
    body = "".join(f'<p style="margin:0 0 16px;line-height:1.6">{p}</p>' for p in paragraphs)
    action = ""
    if button:
        label, href = button
        action = (
            f'<p style="margin:24px 0"><a href="{escape(href, quote=True)}" style="background:{colour};'
            f"color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600;"
            f'display:inline-block">{escape(label)}</a></p>'
            f'<p style="margin:0 0 16px;font-size:13px;color:#52606d;word-break:break-all">'
            f"If the button does not work, copy this address into your browser:<br>{escape(href)}</p>"
        )
    html = (
        '<!doctype html><html lang="en"><body style="margin:0;background:#f5f7f8;'
        'font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif;color:#102a43">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" '
        'style="padding:32px 16px"><table role="presentation" width="560" cellpadding="0" cellspacing="0" '
        'style="max-width:560px;width:100%;background:#ffffff;border-radius:16px;border:1px solid #d9e2ec">'
        f'<tr><td style="padding:28px 32px 8px;font-weight:700;color:{colour};font-size:15px">'
        f"{name}</td></tr>"
        f'<tr><td style="padding:8px 32px 24px"><h1 style="font-size:22px;line-height:1.3;margin:0 0 16px">'
        f"{escape(heading)}</h1>{body}{action}</td></tr>"
        f'<tr><td style="padding:16px 32px 28px;border-top:1px solid #d9e2ec;font-size:12px;'
        f'line-height:1.6;color:#52606d">{footer}</td></tr></table></td></tr></table></body></html>'
    )
    return html, name


def _text(heading: str, paragraphs: list[str], button: tuple[str, str] | None, footer: str) -> str:
    lines = [heading, "", *paragraphs]
    if button:
        lines += ["", f"{button[0]}: {button[1]}"]
    return "\n".join([*lines, "", "--", footer])


def _render(
    brand: dict[str, Any],
    subject: str,
    heading: str,
    html_paragraphs: list[str],
    text_paragraphs: list[str],
    button: tuple[str, str] | None,
    html_footer: str,
    text_footer: str,
) -> Rendered:
    html, _ = _layout(brand, heading, html_paragraphs, button, html_footer)
    return subject, html, _text(heading, text_paragraphs, button, text_footer)


def _both(
    brand: dict[str, Any],
    subject: str,
    heading: str,
    paragraphs: list[str],
    button: tuple[str, str] | None,
    footer: str,
) -> Rendered:
    """For copy with no markup: the same words escaped for HTML and plain for text."""
    return _render(
        brand, subject, heading, [escape(p) for p in paragraphs], paragraphs, button, escape(footer), footer
    )


def _unsubscribe(c: dict[str, Any]) -> tuple[str, str]:
    link = c["unsubscribe_url"]
    return (
        f'You are receiving this because you asked us for it. <a href="{escape(link, quote=True)}" '
        'style="color:#52606d">Stop all email from us</a>.',
        f"You are receiving this because you asked us for it. Stop all email from us: {link}",
    )


def invite(b: dict[str, Any], c: dict[str, Any]) -> Rendered:
    name = b.get("name") or "Company X"
    return _both(
        b,
        f"You have been invited to {name}",
        f"Set up your {name} sign-in",
        [
            f"{c['inviter']} invited you to join {name} as {c['role']}.",
            "The link below lets you add a passkey or an authenticator app. "
            f"It works once and expires in {c['ttl_hours']} hours.",
            "If you were not expecting this, ignore the message and nothing will happen.",
        ],
        ("Set up sign-in", c["link"]),
        "This is an account message. It was sent because an administrator invited this address.",
    )


def new_device(b: dict[str, Any], c: dict[str, Any]) -> Rendered:
    return _both(
        b,
        "New device signed in to your account",
        "A new device signed in",
        [
            f"Your account was just used from a device we have not seen before, at {c['when']}.",
            f"Browser: {c['user_agent']}",
            f"Address: {c['ip']}",
            "If this was you, there is nothing to do. If it was not, sign in, open Your account, "
            "sign that device out and replace your passkey and recovery codes.",
        ],
        ("Review signed-in devices", c["account_url"]),
        "This is a security message and cannot be switched off.",
    )


def break_glass(b: dict[str, Any], c: dict[str, Any]) -> Rendered:
    return _both(
        b,
        "Break-glass access was used",
        "Emergency access to protected data",
        [
            f"{c['actor']} used break-glass access at {c['when']}.",
            f"What was opened: {c['target']}",
            f"Reason given: {c['reason']}",
            "Every Super Admin receives this message. The action is recorded in the audit log "
            "and cannot be removed. If it was not expected, treat it as an incident.",
        ],
        ("Open the audit log", c["audit_log_url"]),
        "This is a security message and cannot be switched off.",
    )


def inquiry_received(b: dict[str, Any], c: dict[str, Any]) -> Rendered:
    html_footer, text_footer = _unsubscribe(c)
    paragraphs = [
        f"Thank you, {c['name']}. Your message has reached us and a person will reply.",
        "We aim to answer within one working day, and usually much sooner.",
        "You do not need to do anything else. If you want to add detail, reply to this email.",
    ]
    return _render(
        b,
        "We have your message",
        "We have your message",
        [escape(p) for p in paragraphs],
        paragraphs,
        None,
        html_footer,
        text_footer,
    )


def inquiry_notify(b: dict[str, Any], c: dict[str, Any]) -> Rendered:
    rows = [f"From: {c['name']} ({c['email_masked']})", f"Source: {c['source']}"]
    if c.get("url"):
        rows.append(f"Website: {c['url']}")
    if c.get("attachments"):
        rows.append(f"Attachments: {c['attachments']}")
    return _both(
        b,
        f"New inquiry from {c['name']}",
        "A new inquiry is waiting",
        [*rows, f"The response target is {c['sla_minutes']} minutes. Open it to see the full message."],
        ("Open the inquiry", c["link"]),
        "Sent to the team address for this workspace.",
    )


def audit_report(b: dict[str, Any], c: dict[str, Any]) -> Rendered:
    html_footer, text_footer = _unsubscribe(c)
    paragraphs = [
        f"Here is the report for {c['site']}.",
        f"Score: {c['score']} out of 100, from {c['findings']} finding(s). "
        f"The most serious: {c['top_finding']}.",
        "Each finding in the report names the check that produced it and the measurement behind it, "
        "so you can verify every point yourself.",
    ]
    if c.get("leak"):
        paragraphs.append(
            f"On the assumptions listed in the report, the gaps found could be costing between "
            f"{c['leak']} a month. That is an estimate with stated assumptions, not a measurement."
        )
    return _render(
        b,
        f"Your website report for {c['site']}",
        "Your website report",
        [escape(p) for p in paragraphs],
        paragraphs,
        ("Open the full report", c["link"]),
        html_footer,
        text_footer,
    )


def dead_letter(b: dict[str, Any], c: dict[str, Any]) -> Rendered:
    return _both(
        b,
        f"A background job failed for good: {c['type']}",
        "A job needs a person",
        [
            f"The job {c['type']} failed {c['attempts']} time(s) and has been set aside.",
            f"Last error: {c['error']}",
            "Open the worker monitor to read every attempt, then requeue or discard it.",
        ],
        ("Open the worker monitor", c["link"]),
        "Sent to the team address for this workspace.",
    )


def test(b: dict[str, Any], c: dict[str, Any]) -> Rendered:
    return _both(
        b,
        "Test message from your workspace",
        "Email is working",
        [
            f"{c['sender']} sent this from the email settings page to check delivery.",
            "If you are reading it, the sender address, the API key and the queue are all in order.",
        ],
        None,
        "Sent on request from the admin app.",
    )


def audit_anchor(b: dict[str, Any], c: dict[str, Any]) -> Rendered:
    return _both(
        b,
        f"Audit log anchor {c['day']}: entry {c['seq']}",
        "Audit log anchor",
        [
            "Keep this message. It is an independent, dated copy of where the audit log stood.",
            f"Workspace: {c['workspace']}",
            f"Entry number: {c['seq']}",
            f"Hash of that entry: {c['head_hash']}",
            f"Recorded at: {c['when']}",
            "If the log is ever altered before this entry, its hashes will no longer lead to this value.",
        ],
        None,
        "Sent automatically once a day to the anchor address for this workspace.",
    )


TEMPLATES: dict[str, Callable[[dict[str, Any], dict[str, Any]], Rendered]] = {
    "invite": invite,
    "new_device": new_device,
    "break_glass": break_glass,
    "inquiry_received": inquiry_received,
    "inquiry_notify": inquiry_notify,
    "audit_report": audit_report,
    "dead_letter": dead_letter,
    "audit_anchor": audit_anchor,
    "test": test,
}
