"""YaGo HTTP and WebSocket entrypoint."""
import os
import asyncio
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.gzip import GZipMiddleware
from starlette.concurrency import run_in_threadpool
from sqlalchemy import text

load_dotenv(Path(__file__).resolve().parents[2] / ".env")

from . import auth, events, maps, services  # noqa: E402
from .db import SessionLocal, engine, migrate  # noqa: E402


@asynccontextmanager
async def lifespan(_):
    migrate()
    yield
    engine.dispose()


app = FastAPI(title="YaGo API", version="2.0.0", lifespan=lifespan)
app.add_middleware(GZipMiddleware, minimum_size=1000)
app.add_middleware(CORSMiddleware,
    allow_origins=[x.strip() for x in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")],
    allow_credentials=True, allow_methods=["GET", "POST", "PATCH", "DELETE"], allow_headers=["Content-Type", "X-CSRF-Token", "Idempotency-Key"])
app.include_router(auth.router)
app.include_router(services.router)
app.include_router(maps.router)


@app.get("/api/health", tags=["health"])
def health():
    with SessionLocal() as db:
        db.execute(text("SELECT 1"))
    return {"ok": True, "db": "connected"}


def socket_identity(token):
    with SessionLocal() as db:
        return auth.session_user(db, token)


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    token = websocket.cookies.get("yago_session")
    identity = await run_in_threadpool(socket_identity, token)
    if not identity:
        await websocket.close(code=4401)
        return
    origin = websocket.headers.get("origin")
    allowed = [x.strip() for x in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")]
    if origin and origin not in allowed:
        await websocket.close(code=4403)
        return
    await websocket.accept()
    events.connections[websocket] = identity["session_id"]
    try:
        while True:
            try:
                await asyncio.wait_for(websocket.receive_text(), timeout=30)
            except asyncio.TimeoutError:
                if not await run_in_threadpool(socket_identity, token):
                    await websocket.close(code=4401)
                    break
    except WebSocketDisconnect:
        pass
    finally:
        events.connections.pop(websocket, None)
