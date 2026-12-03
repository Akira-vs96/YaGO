"""Server-side scooter city, route and 10-metre parking checks (PostGIS)."""
from fastapi import HTTPException
from sqlalchemy import text


def check_area(db, lat, lng, previous=None):
    previous = previous or (lat, lng)
    row = db.execute(text("""WITH points AS (
        SELECT ST_SetSRID(ST_MakePoint(:lng,:lat),4326) AS point,
            ST_SetSRID(ST_MakePoint(:old_lng,:old_lat),4326) AS previous
    ), p AS (
        SELECT point,CASE WHEN ST_Equals(previous,point) THEN point ELSE ST_MakeLine(previous,point) END path FROM points
    ), policy AS (SELECT EXISTS(SELECT 1 FROM parking_zones
        WHERE managed AND category='city' AND kind='service' AND active) AS strict)
    SELECT
      EXISTS(SELECT 1 FROM parking_zones z,p,policy WHERE z.active AND z.kind='service'
        AND (NOT policy.strict OR (z.managed AND z.category='city')) AND ST_Covers(z.boundary,p.path)) AS inside,
      COALESCE((SELECT json_agg(json_build_object('name',z.name,'category',z.category))
        FROM parking_zones z,p WHERE z.active AND z.kind='no_ride' AND ST_Intersects(z.boundary,p.path)), '[]') AS blocked,
      EXISTS(SELECT 1 FROM parking_zones z,p WHERE z.active AND z.kind='slow'
        AND ST_Covers(z.boundary,p.point)) AS slow_point,
      EXISTS(SELECT 1 FROM parking_zones z,p WHERE z.active AND z.kind='slow'
        AND ST_Intersects(z.boundary,p.path)) AS slow_path,
      EXISTS(SELECT 1 FROM parking_zones z,p WHERE z.active AND z.kind='no_parking'
        AND ST_Covers(z.boundary,p.point)) AS no_parking,
      EXISTS(SELECT 1 FROM parking_zones z,p,policy WHERE z.active AND z.kind='parking'
        AND (NOT policy.strict OR z.managed) AND
        CASE WHEN z.center IS NOT NULL AND z.radius_m IS NOT NULL
          THEN ST_DWithin(z.center::geography,p.point::geography,z.radius_m)
          ELSE ST_Covers(z.boundary,p.point) END) AS parking,
      (SELECT json_build_object('id',z.id,'name',z.name,'lat',ST_Y(z.center),'lng',ST_X(z.center),
          'radiusMeters',z.radius_m,'distanceMeters',round(ST_Distance(z.center::geography,p.point::geography)::numeric,1))
       FROM parking_zones z,p WHERE z.active AND z.kind='parking' AND z.center IS NOT NULL
       ORDER BY ST_Distance(z.center::geography,p.point::geography),z.id LIMIT 1) AS nearest
    """), {'lat': lat, 'lng': lng, 'old_lat': previous[0], 'old_lng': previous[1]}).mappings().one()
    ride = row['inside'] and not row['blocked']
    can_park = ride and row['parking'] and not row['no_parking']
    speed = 0 if not ride else 10 if row['slow_point'] else 25
    segment_speed = 0 if not ride else 10 if row['slow_path'] else 25
    message = ('За пределами Астаны катание на самокате запрещено' if not row['inside'] else
               f'Проезд запрещён: {row["blocked"][0]["name"]}' if row['blocked'] else
               'В этой точке парковка запрещена' if row['no_parking'] else
               'Завершение доступно в радиусе 10 м от парковки' if not row['parking'] else
               'Разрешённая парковка — можно завершить аренду')
    return {'insideCity': row['inside'], 'rideAllowed': bool(ride), 'canPark': bool(can_park),
            'maxSpeedKmh': speed, 'segmentMaxSpeedKmh': segment_speed,
            'zoneColor': 'red' if not ride else 'yellow' if speed == 10 else 'green',
            'blockedZones': row['blocked'], 'nearestParking': row['nearest'], 'message': message}


def require_area(db, lat, lng, previous=None, parking=False):
    result = check_area(db, lat, lng, previous)
    if not result['rideAllowed'] or (parking and not result['canPark']):
        raise HTTPException(409, detail={'code': 'scooter_geofence', **result})
    return result
