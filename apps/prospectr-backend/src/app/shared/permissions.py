"""Role to permission map, taken from the BRD's permission matrix (section 14)."""

ROLES = ("super_admin", "scraper_operator", "sdr", "delivery")

ROLE_LABELS = {
    "super_admin": "Super Admin",
    "scraper_operator": "Scraper Operator",
    "sdr": "SDR / Inbox Manager",
    "delivery": "Delivery",
}

_ALL = {
    "dashboard.view",
    "users.manage",
    "audits.run",
    "audits.view",
    "inquiries.view",
    "inquiries.manage",
    "workers.view",
    "workers.manage",
    "audit_log.view_own",
    "audit_log.view_all",
    "suppression.view",
    "suppression.add",
    "suppression.manage",
    "consent.view",
    "dsar.manage",
    "email.view",
    "email.manage",
    "site.manage",
    "analytics.view",
    "security.manage",
    "workspace.manage",
}

PERMISSIONS: dict[str, frozenset[str]] = {
    "super_admin": frozenset(_ALL),
    "scraper_operator": frozenset(
        {
            "dashboard.view",
            "audits.run",
            "audits.view",
            "inquiries.view",
            "workers.view",
            "workers.manage",
            "audit_log.view_own",
        }
    ),
    "sdr": frozenset(
        {
            "dashboard.view",
            "audits.run",  # Module 5 names the SDR as a user of the deep auditor.
            "audits.view",
            "inquiries.view",
            "inquiries.manage",
            "workers.view",
            "audit_log.view_own",
            "suppression.view",
            "suppression.add",
            "email.view",
            "analytics.view",
        }
    ),
    "delivery": frozenset({"dashboard.view", "inquiries.view"}),
}


def permissions_for(role: str) -> frozenset[str]:
    return PERMISSIONS.get(role, frozenset())
