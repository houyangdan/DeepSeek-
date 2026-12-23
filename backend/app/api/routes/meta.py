from fastapi import APIRouter

from app.core.config import settings

router = APIRouter(tags=["meta"])


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/meta")
def meta() -> dict[str, str]:
    return {"llm_mode": settings.llm_mode, "model": settings.DEEPSEEK_MODEL}
