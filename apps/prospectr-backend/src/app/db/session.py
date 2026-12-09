"""Database engine and the row-level-security context every transaction runs in.

Policies read three transaction-local settings:

- app.tenant_id: the tenant whose rows are visible.
- app.context: '' for ordinary requests, 'auth' while a login is still finding
  its user, 'worker' while a worker claims jobs, 'system' for bootstrap.
- role: public website writes step down to prospectr_public (insert-only).

set_config(..., true) scopes each value to the current transaction, so a pooled
connection can never carry one request's tenant into the next.
"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.config.settings import get_settings

engine = create_async_engine(get_settings().database_url, pool_pre_ping=True, pool_size=10)
SessionFactory = async_sessionmaker(engine, expire_on_commit=False)


async def set_context(db: AsyncSession, *, tenant_id: UUID | None = None, context: str = "") -> None:
    await db.execute(
        text("SELECT set_config('app.tenant_id', :t, true), set_config('app.context', :c, true)"),
        {"t": str(tenant_id) if tenant_id else "", "c": context},
    )


async def use_public_role(db: AsyncSession) -> None:
    """Drop to the insert-only role for the rest of this transaction."""
    await db.execute(text("SET LOCAL ROLE prospectr_public"))


async def reset_role(db: AsyncSession) -> None:
    """Return to the app role after a stretch as prospectr_public."""
    await db.execute(text("RESET ROLE"))


@asynccontextmanager
async def transaction(*, tenant_id: UUID | None = None, context: str = "") -> AsyncIterator[AsyncSession]:
    """One transaction with its RLS context set. Commits on success."""
    async with SessionFactory() as db, db.begin():
        await set_context(db, tenant_id=tenant_id, context=context)
        yield db
