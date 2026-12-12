"""Apply the checked-in Astana map after backing up the selected database."""
import argparse
import json
import os
import shutil
import subprocess
from contextlib import nullcontext
from datetime import datetime
from pathlib import Path

from sqlalchemy import text
from sqlalchemy.engine import make_url
from app.db import DATABASE_URL, SessionLocal, migrate

ROOT = Path(__file__).resolve().parent


def apply(path):
    data = json.loads(path.read_text(encoding='utf-8'))
    features = data['features']
    parking = [f for f in features if f['properties']['kind'] == 'parking']
    if len(parking) != 100 or any(p['properties'].get('radiusMeters') != 10 for p in parking):
        raise ValueError('Expected exactly 100 parking locations with a 10 m radius')
    if len({f['properties']['key'] for f in features}) != len(features):
        raise ValueError('Duplicate source keys')
    for category in ('city', 'park', 'water', 'bridge'):
        if not any(f['properties']['category'] == category for f in features):
            raise ValueError(f'Missing map category: {category}')
    cli = shutil.which('pg_dump') or 'C:/Program Files/PostgreSQL/18/bin/pg_dump.exe'
    url = make_url(DATABASE_URL)
    env = {**os.environ, 'PGHOST': url.host, 'PGPORT': str(url.port or 5432), 'PGDATABASE': url.database,
           'PGUSER': url.username, 'PGPASSWORD': url.password or '', 'PGCONNECT_TIMEOUT': '15',
           'PGSSLMODE': url.query.get('sslmode', 'prefer'),
           'PGCHANNELBINDING': url.query.get('channel_binding', 'prefer')}
    backup = ROOT.parents[1] / '.backups' / f'astana-before-{datetime.now():%Y%m%d-%H%M%S}.dump'
    backup.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([cli, '--no-password', '--format=custom', f'--file={backup}'], env=env, check=True, timeout=90)
    if backup.stat().st_size < 100:
        raise RuntimeError('Backup is unexpectedly small')
    print(f'Backup saved: {backup.name}', flush=True)
    os.environ['BACKUP_CONFIRMED'] = '1'
    migrate()
    install_data(data)


def install_data(data, *, session=None):
    features = data['features']
    with (SessionLocal.begin() if session is None else nullcontext(session)) as db:
        db.execute(text("SELECT pg_advisory_xact_lock(973602)"))
        db.execute(text("""UPDATE parking_zones SET active=false WHERE
            (managed AND NOT (source_key = ANY(:keys))) OR
            (NOT managed AND (kind='parking' OR name LIKE 'Зона обслуживания · %'
                OR name IN ('Зона обслуживания Астаны','Центр Астаны','Демо-зона запрета')))
        """), {'keys': [f['properties']['key'] for f in features]})
        db.execute(text("""WITH features AS (
            SELECT value f FROM jsonb_array_elements(CAST(:payload AS jsonb)->'features')
        ), shapes AS (
            SELECT f->'properties' p,ST_Multi(ST_CollectionExtract(ST_MakeValid(
                ST_SetSRID(ST_GeomFromGeoJSON((f->'geometry')::text),4326)),3)) boundary
            FROM features
        ), locations AS (
            SELECT p,boundary,CASE WHEN p->>'kind'='parking' THEN
                ST_SetSRID(ST_MakePoint((p->'center'->>0)::float,(p->'center'->>1)::float),4326) END center
            FROM shapes
        ) INSERT INTO parking_zones(name,kind,boundary,active,source_key,category,managed,center,radius_m)
          SELECT p->>'name',p->>'kind',CASE WHEN center IS NOT NULL
              THEN ST_Multi(ST_Buffer(center::geography,10)::geometry) ELSE boundary END,
              true,p->>'key',p->>'category',true,center,CASE WHEN center IS NOT NULL THEN 10 END
          FROM locations ON CONFLICT(source_key) DO UPDATE SET name=EXCLUDED.name,kind=EXCLUDED.kind,
            boundary=EXCLUDED.boundary,active=true,category=EXCLUDED.category,managed=true,
            center=EXCLUDED.center,radius_m=EXCLUDED.radius_m
        """), {'payload': json.dumps(data, ensure_ascii=False)})
        # Check exact PostGIS metre disks, not only the build-time local projection.
        invalid = db.scalar(text("""SELECT count(*) FROM parking_zones p
            WHERE p.managed AND p.active AND p.kind='parking' AND (
              NOT EXISTS(SELECT 1 FROM parking_zones c WHERE c.active AND c.managed AND c.category='city'
                AND ST_Covers(c.boundary,p.boundary)) OR
              EXISTS(SELECT 1 FROM parking_zones b WHERE b.active AND b.kind='no_ride'
                AND ST_Intersects(b.boundary,p.boundary)))"""))
        if invalid:
            raise RuntimeError(f'{invalid} parking disks overlap a forbidden area; import rolled back')
        count = db.scalar(text("SELECT count(*) FROM parking_zones WHERE active AND kind='parking'"))
        if count != 100:
            raise RuntimeError(f'Expected 100 active parking locations, found {count}')
        if os.getenv('DEMO_MODE') == '1':
            db.execute(text("""WITH target AS (
                SELECT center,row_number() OVER(ORDER BY source_key) rn FROM parking_zones
                WHERE active AND managed AND kind='parking' AND source_key IN
                ('astana-parking-001','astana-parking-002','astana-parking-003')
            ), fleet AS (SELECT id,row_number() OVER(ORDER BY code) rn FROM scooters s
                WHERE code IN ('YG-101','YG-102','YG-103') AND status='available'
                AND NOT EXISTS(SELECT 1 FROM scooter_rentals r WHERE r.scooter_id=s.id AND r.status='active'))
            UPDATE scooters s SET lat=ST_Y(t.center),lng=ST_X(t.center) FROM fleet f JOIN target t USING(rn)
            WHERE s.id=f.id"""))
    print(f'Imported {len(features)} zones; parking locations: 100; radius: 10 m', flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--file', type=Path, default=ROOT / 'data/astana-scooter-zones.geojson')
    args = parser.parse_args()
    apply(args.file)
