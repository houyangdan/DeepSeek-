from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.security import hash_password, verify_password
from app.models import User

_DUMMY_PASSWORD_HASH = hash_password("dummy-password-for-timing-equalization")


def _normalize_email(email: str) -> str:
    return email.strip().lower()


def _email_taken(db: Session, email: str) -> bool:
    return db.scalar(select(User.id).where(User.email == email)) is not None


def _username_taken(db: Session, username: str) -> bool:
    return (
        db.scalar(
            select(User.id).where(func.lower(User.username) == username.lower())
        )
        is not None
    )


def register_user(db: Session, *, username: str, email: str, password: str) -> User:
    normalized_email = _normalize_email(email)
    normalized_username = username.strip()

    if _email_taken(db, normalized_email):
        raise AppError(409, "EMAIL_TAKEN", "该邮箱已被注册")
    if _username_taken(db, normalized_username):
        raise AppError(409, "USERNAME_TAKEN", "该用户名已被使用")

    user = User(
        email=normalized_email,
        username=normalized_username,
        password_hash=hash_password(password),
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        if _email_taken(db, normalized_email):
            raise AppError(409, "EMAIL_TAKEN", "该邮箱已被注册") from None
        if _username_taken(db, normalized_username):
            raise AppError(409, "USERNAME_TAKEN", "该用户名已被使用") from None
        raise AppError(409, "EMAIL_TAKEN", "该邮箱已被注册") from None
    return user


def authenticate_user(db: Session, *, email: str, password: str) -> User | None:
    normalized_email = _normalize_email(email)
    user = db.scalar(select(User).where(User.email == normalized_email))
    if user is None:
        # 对不存在的账号也执行一次密码校验，避免通过响应耗时枚举邮箱
        verify_password(password, _DUMMY_PASSWORD_HASH)
        return None

    ok, new_hash = verify_password(password, user.password_hash)
    if not ok:
        return None

    if new_hash is not None:
        user.password_hash = new_hash
        db.commit()
    return user
