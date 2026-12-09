"""Every module's router, mounted under /api/v1."""

from fastapi import APIRouter

from app.modules.ads.routes import router as ads_router
from app.modules.analytics.routes import router as analytics_router
from app.modules.audit_log.routes import router as audit_log_router
from app.modules.audits.routes import router as audits_router
from app.modules.auth.routes import router as auth_router
from app.modules.compliance.routes import router as compliance_router
from app.modules.dashboard.routes import router as dashboard_router
from app.modules.email.routes import router as email_router
from app.modules.inquiries.routes import router as inquiries_router
from app.modules.jobs.routes import router as jobs_router
from app.modules.proxies.routes import router as proxies_router
from app.modules.public.routes import router as public_router
from app.modules.security.routes import router as security_router
from app.modules.site.routes import router as site_router
from app.modules.users.routes import router as users_router
from app.modules.workspace.routes import router as workspace_router

api_router = APIRouter(prefix="/api/v1")
for router in (
    auth_router,
    users_router,
    audit_log_router,
    audits_router,
    ads_router,
    jobs_router,
    proxies_router,
    inquiries_router,
    compliance_router,
    email_router,
    site_router,
    analytics_router,
    security_router,
    workspace_router,
    dashboard_router,
    public_router,
):
    api_router.include_router(router)
