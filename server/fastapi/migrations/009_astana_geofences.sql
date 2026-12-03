ALTER TABLE parking_zones ALTER COLUMN boundary TYPE geometry(MultiPolygon,4326)
    USING ST_Multi(boundary);
ALTER TABLE parking_zones DROP CONSTRAINT IF EXISTS parking_zones_kind_check;
ALTER TABLE parking_zones ADD CONSTRAINT parking_zones_kind_check
    CHECK (kind IN ('service','parking','no_parking','no_ride'));
ALTER TABLE parking_zones ADD COLUMN source_key text UNIQUE;
ALTER TABLE parking_zones ADD COLUMN category varchar(30);
ALTER TABLE parking_zones ADD COLUMN managed boolean NOT NULL DEFAULT false;
ALTER TABLE parking_zones ADD COLUMN center geometry(Point,4326);
ALTER TABLE parking_zones ADD COLUMN radius_m integer CHECK (radius_m IS NULL OR radius_m >= 10);
ALTER TABLE scooter_rentals ADD COLUMN last_lat numeric(9,6);
ALTER TABLE scooter_rentals ADD COLUMN last_lng numeric(9,6);
ALTER TABLE scooter_rentals ADD COLUMN position_at timestamptz;
UPDATE scooter_rentals r SET last_lat=s.lat,last_lng=s.lng,position_at=now()
    FROM scooters s WHERE s.id=r.scooter_id AND r.status='active';
INSERT INTO schema_versions(version) VALUES (10);
