ALTER TABLE parking_zones DROP CONSTRAINT IF EXISTS parking_zones_kind_check;
ALTER TABLE parking_zones ADD CONSTRAINT parking_zones_kind_check
    CHECK (kind IN ('service','parking','no_parking','no_ride','slow'));
INSERT INTO schema_versions(version) VALUES (11);
