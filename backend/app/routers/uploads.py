"""Photos (avatars, "our toothbrush") and recorded voice prompts uploaded by parents."""
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, UploadFile

from app.auth import require_parent
from app.config import UPLOAD_DIR

router = APIRouter(prefix="/api/uploads", tags=["uploads"])

ALLOWED = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "audio/webm": ".webm",
    "audio/ogg": ".ogg",
    "audio/mp4": ".m4a",
    "audio/mpeg": ".mp3",
}
MAX_BYTES = 10 * 1024 * 1024


@router.post("", status_code=201)
async def upload(file: UploadFile, _=Depends(require_parent)) -> dict[str, str]:
    content_type = (file.content_type or "").split(";")[0].strip()
    suffix = ALLOWED.get(content_type)
    if suffix is None:
        raise HTTPException(status_code=415, detail="unsupported_file_type")
    data = await file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="file_too_large")

    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    name = f"{uuid.uuid4().hex}{suffix}"
    Path(UPLOAD_DIR / name).write_bytes(data)
    return {"url": f"/uploads/{name}"}
