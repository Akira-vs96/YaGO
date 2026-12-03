"""Focused weeks 13–15 acceptance. Only use a separately seeded yago_team_* DB."""
import asyncio
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.engine import make_url

from app import services
from app.db import DATABASE_URL, SessionLocal
from app.main import app
from final_checks import (check_access, check_orders, check_fleet,
                          check_provider_timeout, check_analytics_volume)


def request(client, method, path, payload=None, key=None):
    headers = {"X-CSRF-Token": client.cookies.get("yago_csrf", "")}
    if key:
        headers["Idempotency-Key"] = key
    return client.request(method, path, json=payload, headers=headers)


def check(response, expected):
    assert response.status_code == expected, f"{response.status_code} {response.text}"
    return response.json()


async def fixed_route(start, end):
    return {"distance": 2500, "duration": 600, "geometry": {
        "type": "LineString", "coordinates": [[start.lng, start.lat], [end.lng, end.lat]]}}


def main():
    if not (make_url(DATABASE_URL).database or '').startswith('yago_team_'):
        raise SystemExit('Select a separately seeded yago_team_* acceptance database.')
    services.driving_route = fixed_route
    suffix = uuid4().hex[:10]
    parking = {"address": "Учебная парковка", "lat": 51.128, "lng": 71.421}
    with SessionLocal() as db:
        point = db.execute(text("SELECT ST_Y(center) lat,ST_X(center) lng FROM parking_zones WHERE active AND managed AND kind='parking' ORDER BY source_key LIMIT 1")).mappings().first()
        if point:
            parking.update(lat=point['lat'], lng=point['lng'])
    taxi = {"type": "taxi", "start": parking,
            "end": {"address": "Учебный финиш", "lat": 51.132, "lng": 71.431}}
    with TestClient(app) as customer, TestClient(app) as operator, TestClient(app) as admin:
        check(request(customer, "POST", "/api/auth/register", {
            "email": f"team-{suffix}@test.yago.local", "password": "Team-Acceptance-2026!",
            "full_name": "Учебная приёмка команды"}), 201)
        check(request(customer, "POST", "/api/auth/student/verify", {"code": "YAGO-STUDENT"}), 200)
        for client, role in ((operator, 'operator'), (admin, 'admin')):
            check(request(client, 'POST', '/api/auth/login', {
                'email': f'{role}@demo.yago.test', 'password': 'YaGo-demo-2026!'}), 200)
        # Interrupted acceptance runs can leave demand-producing fixture orders.
        # Cancel only synthetic test accounts, through the ordinary audited API.
        with SessionLocal() as db:
            leftovers = db.scalars(text("""SELECT o.id FROM orders o JOIN users u ON u.id=o.customer_id
                WHERE o.service_type_code='taxi' AND o.status_code IN ('pending','assigned')
                AND (u.email LIKE 'client-%@test.yago.local' OR u.email LIKE 'team-%@test.yago.local')
                ORDER BY o.created_at""")).all()
        for order_id in leftovers:
            check(request(operator, 'PATCH', f'/api/orders/{order_id}/status', {'status': 'cancelled'}), 200)
        print(f'Prepared isolated fixture; cancelled {len(leftovers)} previous test orders', flush=True)
        print('Checking access and login limits', flush=True)
        check_access(request, check, customer, operator, admin, suffix)
        print('Checking concurrent orders, demand and saved amounts', flush=True)
        check_orders(request, check, customer, operator, taxi)
        vehicle = check(request(operator, 'POST', '/api/operator/scooters', {
            'code': f'TEAM-{suffix}', 'qrCode': f'TEAM-QR-{suffix}',
            'lat': parking['lat'], 'lng': parking['lng'], 'battery': 90}), 201)
        print('Checking fleet races, repeated start and finish', flush=True)
        check_fleet(request, check, customer, operator, vehicle, parking)
        print('Checking provider timeouts and analytics', flush=True)
        asyncio.run(check_provider_timeout())
        check_analytics_volume()
        with SessionLocal() as db:
            assert db.scalar(text('SELECT max(version) FROM schema_versions')) >= 9
        check(request(customer, 'POST', '/api/auth/logout'), 200)
        check(request(customer, 'GET', '/api/auth/me'), 401)
    print('Team acceptance weeks 13–15: PASS', flush=True)


if __name__ == '__main__':
    main()
