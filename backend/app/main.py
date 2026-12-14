import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.config import CALENDAR_SYNC_INTERVAL_SECONDS, DATA_DIR, STATIC_DIR, UPLOAD_DIR
from app.db import SessionLocal
from app.migrations import upgrade_database
from app.realtime import manager
from app.routers import auth, calendar, profiles, rewards, routines, uploads
from app.seed import seed_if_empty
from app.services.calendar.sync import sync_loop


@asynccontextmanager
async def lifespan(_app: FastAPI):
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    upgrade_database()
    with SessionLocal() as db:
        seed_if_empty(db)
    sync_task = asyncio.create_task(
        sync_loop(SessionLocal, CALENDAR_SYNC_INTERVAL_SECONDS, on_synced=lambda: manager.broadcast("calendar"))
    )
    yield
    sync_task.cancel()


app = FastAPI(title="Family Planner", lifespan=lifespan)

for module in (auth, profiles, routines, rewards, uploads, calendar):
    app.include_router(module.router)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text()  # clients only listen; this keeps the socket open
    except WebSocketDisconnect:
        manager.disconnect(websocket)


UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")

# The built frontend (single-page app). Unknown paths fall back to index.html so client routing works.
if STATIC_DIR.exists():
    app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith("api/"):
            raise HTTPException(status_code=404)
        candidate = (STATIC_DIR / path).resolve()
        if path and candidate.is_file() and STATIC_DIR.resolve() in candidate.parents:
            return FileResponse(candidate)
        return FileResponse(STATIC_DIR / "index.html")
