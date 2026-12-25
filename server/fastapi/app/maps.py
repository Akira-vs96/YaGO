"""OpenStreetMap address integration with modest caching and provider pacing."""
import asyncio
import os
import time

import httpx
from fastapi import APIRouter, HTTPException, Query

router = APIRouter(prefix="/api", tags=["maps"])
cache = {}
CACHE_TTL_SECONDS = 600
CACHE_MAX_SIZE = 512
gate = asyncio.Lock()
last_request = 0.0


def _timeout_seconds(env_name: str, default: float) -> float:
    try:
        value = float(os.getenv(env_name, str(default)))
        return value if value > 0 else default
    except ValueError:
        return default


def _prune_cache(now: float) -> None:
    expired = [k for k, (ts, _) in cache.items() if now - ts >= CACHE_TTL_SECONDS]
    for k in expired:
        cache.pop(k, None)
    while len(cache) >= CACHE_MAX_SIZE:
        oldest_key = min(cache, key=lambda k: cache[k][0])
        cache.pop(oldest_key, None)


async def nominatim(path, params):
    global last_request
    key = (path, tuple(sorted(params.items())))
    now = time.monotonic()
    entry = cache.get(key)
    if entry and now - entry[0] < CACHE_TTL_SECONDS:
        return entry[1]
    timeout = _timeout_seconds("NOMINATIM_TIMEOUT_SECONDS", 8.0)
    async with gate:
        await asyncio.sleep(max(0, 1.1 - (time.monotonic() - last_request)))
        last_request = time.monotonic()
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                response = await client.get(os.getenv("NOMINATIM_BASE_URL", "https://nominatim.openstreetmap.org").rstrip("/") + path,
                    params={**params, "format": "jsonv2", "accept-language": "ru"},
                    headers={"User-Agent": os.getenv("NOMINATIM_USER_AGENT", "YaGo educational app (contact: example@example.com)")})
                response.raise_for_status()
                data = response.json()
        except (httpx.HTTPError, ValueError) as exc:
            raise HTTPException(503, "Поиск адресов временно недоступен") from exc
        now = time.monotonic()
        _prune_cache(now)
        cache[key] = (now, data)
        return data


@router.get("/geocode")
async def geocode(q: str = Query(min_length=3, max_length=200)):
    query = q if "астан" in q.lower() else f"{q}, Астана, Казахстан"
    results = await nominatim("/search", {"q": query, "limit": 5, "countrycodes": "kz"})
    return [{"address": r["display_name"], "lat": float(r["lat"]), "lng": float(r["lon"])} for r in results]


@router.get("/reverse-geocode")
async def reverse_geocode(lat: float = Query(ge=-90, le=90), lng: float = Query(ge=-180, le=180)):
    result = await nominatim("/reverse", {"lat": lat, "lon": lng, "zoom": 18})
    if not result.get("display_name"):
        raise HTTPException(404, "Адрес для точки не найден")
    return {"address": result["display_name"], "lat": lat, "lng": lng}


@router.get("/routes")
async def route(
    startLat: float = Query(ge=-90, le=90),
    startLng: float = Query(ge=-180, le=180),
    endLat: float = Query(ge=-90, le=90),
    endLng: float = Query(ge=-180, le=180),
):
    from .services import Point, driving_route
    result = await driving_route(Point(address="Начало", lat=startLat, lng=startLng),
                                 Point(address="Конец", lat=endLat, lng=endLng))
    return {"provider": "OSRM", "profile": "driving", "geometry": result["geometry"],
            "distanceMeters": round(result["distance"]), "durationSeconds": round(result["duration"])}
