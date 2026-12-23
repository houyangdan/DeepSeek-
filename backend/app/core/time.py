from datetime import datetime, timezone


def utcnow() -> datetime:
    """返回无时区的 UTC 当前时间，用于存入 MySQL DATETIME。"""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def to_iso_utc(dt: datetime) -> str:
    """把数据库中的无时区 UTC 时间序列化为带 Z 后缀的 ISO 8601 字符串。"""
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    else:
        dt = dt.astimezone(timezone.utc)
    return dt.isoformat().replace("+00:00", "Z")
