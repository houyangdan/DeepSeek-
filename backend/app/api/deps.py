from fastapi import Depends, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.core.security import decode_access_token
from app.db.session import get_db
from app.models import User


def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token = request.cookies.get(settings.COOKIE_NAME)
    user_id = decode_access_token(token) if token else None
    if user_id is None:
        raise AppError(401, "NOT_AUTHENTICATED", "请先登录或登录已过期")

    user = db.get(User, user_id)
    if user is None:
        raise AppError(401, "NOT_AUTHENTICATED", "请先登录或登录已过期")
    return user
