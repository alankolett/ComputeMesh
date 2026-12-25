from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import User
from app.security import hash_password


def ensure_seed_user(db: Session) -> User:
    settings = get_settings()
    user = db.scalar(select(User).where(User.email == settings.seed_admin_email))
    if user:
        return user
    user = User(
        email=settings.seed_admin_email,
        name="ComputeMesh Operator",
        role="admin",
        password_hash=hash_password(settings.seed_admin_password),
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user
