"""YaGo HTTP and WebSocket entrypoint."""
import os
import asyncio
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.gzip import GZipMiddleware
from starlette.concurrency import run_in_threadpool
from sqlalchemy import text

load_dotenv(Path(__file__).resolve().parents[2] / ".env")

from . import auth, events, maps, services  # noqa: E402
from .db import SessionLocal, engine, migrate  # noqa: E402

DOCS_PATHS = {"/docs", "/docs/oauth2-redirect", "/redoc", "/openapi.json"}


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


@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(self), camera=(), microphone=()"
    response.headers["Cross-Origin-Opener-Policy"] = "same-origin"
    if request.url.path not in DOCS_PATHS:
        response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
    if os.getenv("COOKIE_SECURE") == "1":
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


app.include_router(auth.router)
app.include_router(services.router)
app.include_router(maps.router)


@app.get("/health", tags=["health"])
def health_live():
    return {"ok": True, "service": "yago-api"}


@app.get("/api/health", tags=["health"])
def health():
    try:
        with SessionLocal() as db:
            db.execute(text("SELECT 1"))
    except Exception:
        return JSONResponse({"ok": False, "db": "unavailable"}, status_code=503)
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
