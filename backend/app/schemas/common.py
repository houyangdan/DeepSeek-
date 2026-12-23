from datetime import datetime
from typing import Annotated

from pydantic import PlainSerializer

from app.core.time import to_iso_utc

UtcDatetime = Annotated[
    datetime,
    PlainSerializer(to_iso_utc, return_type=str, when_used="json"),
]
