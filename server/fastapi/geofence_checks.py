"""Astana scooter regression checks. Mutates only a guarded yago_team_* demo DB."""
from uuid import uuid4

from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.engine import make_url

from app.db import DATABASE_URL, SessionLocal
from app.geofences import check_area
from app.main import app


def main():
    if not (make_url(DATABASE_URL).database or '').startswith('yago_team_'):
        raise SystemExit('Use a separate yago_team_* demo database')
    with SessionLocal() as db:
        assert db.scalar(text('SELECT max(version) FROM schema_versions')) == 11
        assert db.scalar(text("SELECT count(*) FROM parking_zones WHERE active AND kind='parking'")) == 100
        assert db.scalar(text("SELECT count(*) FROM parking_zones WHERE active AND kind='parking' AND radius_m<>10")) == 0
        points = db.execute(text("""SELECT ST_Y(center) lat,ST_X(center) lng,
            ST_Y(ST_Project(center::geography,9.9,0)::geometry) near_lat,
            ST_X(ST_Project(center::geography,9.9,0)::geometry) near_lng,
            ST_Y(ST_Project(center::geography,10.1,0)::geometry) far_lat,
            ST_X(ST_Project(center::geography,10.1,0)::geometry) far_lng
            FROM parking_zones WHERE active AND kind='parking' ORDER BY source_key LIMIT 1""")).mappings().one()
        center = {'lat': points['lat'], 'lng': points['lng']}
        near = {'lat': points['near_lat'], 'lng': points['near_lng']}
        far = {'lat': points['far_lat'], 'lng': points['far_lng']}
        assert check_area(db, **center)['canPark']
        assert check_area(db, **near)['canPark']
        assert not check_area(db, **far)['canPark']
        samples = db.execute(text("""SELECT DISTINCT ON(category) category,
            ST_Y(ST_PointOnSurface(boundary)) lat,ST_X(ST_PointOnSurface(boundary)) lng
            FROM parking_zones WHERE active AND kind='no_ride' ORDER BY category,source_key""")).mappings().all()
        assert {p['category'] for p in samples} == {'park','water','bridge'}
        for sample in samples:
            area = check_area(db, sample['lat'], sample['lng'])
            assert not area['rideAllowed'] and area['maxSpeedKmh'] == 0 and area['zoneColor'] == 'red', sample['category']
        slow = db.execute(text("""SELECT ST_Y(ST_PointOnSurface(boundary)) lat,
            ST_X(ST_PointOnSurface(boundary)) lng FROM parking_zones WHERE active AND kind='slow' LIMIT 1""")).mappings().one()
        slow_area = check_area(db, slow['lat'], slow['lng'])
        assert slow_area['rideAllowed'] and slow_area['maxSpeedKmh'] == 10 and slow_area['zoneColor'] == 'yellow'
        green = db.execute(text("""SELECT ST_Y(p.center) lat,ST_X(p.center) lng FROM parking_zones p
            WHERE p.active AND p.kind='parking' AND NOT EXISTS(SELECT 1 FROM parking_zones s
            WHERE s.active AND s.kind='slow' AND ST_Intersects(s.boundary,p.boundary)) LIMIT 1""")).mappings().one()
        assert check_area(db, green['lat'], green['lng'])['maxSpeedKmh'] == 25
        # A segment crossing a slow strip stays limited to 10 even when its endpoint is green.
        db.execute(text("""INSERT INTO parking_zones(name,kind,boundary) VALUES (:name,'slow',
            ST_Multi(ST_Buffer(ST_SetSRID(ST_MakePoint(:lng,:lat),4326)::geography,3)::geometry))"""),
            {'name': f'Rollback speed fixture {uuid4()}', **green})
        destination = db.execute(text("""SELECT ST_Y(ST_Project(ST_SetSRID(ST_MakePoint(:lng,:lat),4326)::geography,8,0)::geometry) lat,
            ST_X(ST_Project(ST_SetSRID(ST_MakePoint(:lng,:lat),4326)::geography,8,0)::geometry) lng"""), dict(green)).mappings().one()
        segment = check_area(db, destination['lat'], destination['lng'], (green['lat'], green['lng']))
        assert segment['maxSpeedKmh'] == 25 and segment['segmentMaxSpeedKmh'] == 10
        db.rollback()
        crossing = db.execute(text("""WITH parks AS (
            SELECT ST_Transform(boundary,32642) g FROM parking_zones
            WHERE active AND kind='no_ride' AND category='park'
        ), lines AS (
            SELECT ST_Transform(ST_SetSRID(ST_MakeLine(
                ST_MakePoint(ST_XMin(g)-5,ST_Y(ST_PointOnSurface(g))),
                ST_MakePoint(ST_XMax(g)+5,ST_Y(ST_PointOnSurface(g)))),32642),4326) g FROM parks
        ) SELECT ST_Y(ST_StartPoint(l.g)) a_lat,ST_X(ST_StartPoint(l.g)) a_lng,
            ST_Y(ST_EndPoint(l.g)) b_lat,ST_X(ST_EndPoint(l.g)) b_lng FROM lines l
            WHERE EXISTS(SELECT 1 FROM parking_zones c WHERE c.active AND c.managed AND c.category='city' AND ST_Covers(c.boundary,l.g))
            AND NOT EXISTS(SELECT 1 FROM parking_zones b WHERE b.active AND b.kind='no_ride'
                AND (ST_Intersects(b.boundary,ST_StartPoint(l.g)) OR ST_Intersects(b.boundary,ST_EndPoint(l.g))))
            LIMIT 1""")).mappings().first()
        assert crossing, 'No independent allowed-endpoint crossing fixture found'
        assert check_area(db, crossing['a_lat'], crossing['a_lng'])['rideAllowed']
        assert check_area(db, crossing['b_lat'], crossing['b_lng'])['rideAllowed']
        assert not check_area(db, crossing['b_lat'], crossing['b_lng'],
                              (crossing['a_lat'], crossing['a_lng']))['rideAllowed']
        outside = {'lat': 50.7, 'lng': 71.0}
        assert not check_area(db, **outside)['insideCity']
        # A manual service rectangle cannot extend the imported city boundary.
        db.execute(text("""INSERT INTO parking_zones(name,kind,boundary)
            VALUES (:name,'service',ST_Multi(ST_MakeEnvelope(70.9,50.6,71.1,50.8,4326)))"""),
            {'name': f'Rollback fixture {uuid4()}'})
        assert not check_area(db, **outside)['rideAllowed']
        db.rollback()
    print('PASS: 25/10/0 km/h, slow segment, 100 parking disks, 9.9/10.1 metres, parks, bridges, water and city boundary', flush=True)

    def request(client, method, path, body=None, key=None, expected=200):
        headers = {'X-CSRF-Token': client.cookies.get('yago_csrf', '')}
        if key:
            headers['Idempotency-Key'] = key
        response = client.request(method, path, json=body, headers=headers)
        assert response.status_code == expected, f'{path}: {response.status_code} {response.text}'
        return response.json()

    with TestClient(app) as customer, TestClient(app) as operator:
        suffix = uuid4().hex[:10]
        request(customer, 'POST', '/api/auth/register', {
            'email': f'geo-{suffix}@test.yago.local', 'password': 'Geo-Checks-2026!', 'full_name': 'Геозоны тест'}, expected=201)
        for point, limit, color in ((slow, 10, 'yellow'), (green, 25, 'green'), (outside, 0, 'red')):
            area = request(customer, 'GET', f'/api/scooter-area?lat={point["lat"]}&lng={point["lng"]}')
            assert area['maxSpeedKmh'] == limit and area['zoneColor'] == color
        request(operator, 'POST', '/api/auth/login', {'email': 'operator@demo.yago.test', 'password': 'YaGo-demo-2026!'})
        vehicle = request(operator, 'POST', '/api/operator/scooters', {
            'code': f'GEO-{suffix}', 'qrCode': f'GEO-QR-{suffix}', 'battery': 90, **center}, expected=201)
        reservation = request(customer, 'POST', '/api/scooters/reserve', {'scooterId': vehicle['id']}, suffix, 201)
        qr = request(customer, 'GET', f'/api/reservations/{reservation["id"]}/demo-qr')
        rental = request(customer, 'POST', f'/api/reservations/{reservation["id"]}/start', {'qrCode': qr['qrCode']})
        path = f'/api/rentals/{rental["id"]}'
        request(customer, 'POST', path + '/position', outside, expected=409)
        for sample in samples:
            request(customer, 'POST', path + '/position', {'lat': sample['lat'], 'lng': sample['lng']}, expected=409)
        request(customer, 'POST', path + '/position', far)
        request(customer, 'POST', path + '/finish', far, expected=409)
        request(customer, 'POST', path + '/position', near)
        finished = request(customer, 'POST', path + '/finish', near)
        assert finished['status'] == 'completed'
        assert request(customer, 'POST', path + '/finish', outside)['total'] == finished['total']
        with SessionLocal() as db:
            assert db.scalar(text('SELECT count(*) FROM payments WHERE rental_id=:id'), {'id': rental['id']}) == 1
        request(operator, 'PATCH', f'/api/operator/scooters/{vehicle["id"]}', {'status': 'maintenance', 'battery': 90})
        print('PASS: HTTP enforcement, rejected forbidden movement, 10 m finish and one payment', flush=True)


if __name__ == '__main__':
    main()
