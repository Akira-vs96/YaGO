-- PostGIS partial GiST/geography indexes and relational indexes for hot queries.
CREATE INDEX IF NOT EXISTS ix_parking_zones_active_boundary
    ON parking_zones USING gist(boundary) WHERE active;
CREATE INDEX IF NOT EXISTS ix_parking_zones_parking_center_geog
    ON parking_zones USING gist((center::geography))
    WHERE active AND kind = 'parking' AND center IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_parking_zones_active_kind
    ON parking_zones(kind, category, managed) WHERE active;

CREATE INDEX IF NOT EXISTS ix_tariffs_service_valid
    ON tariffs(service_type_code, valid_from DESC, id DESC);
CREATE INDEX IF NOT EXISTS ix_orders_taxi_pending
    ON orders(service_type_code) WHERE status_code = 'pending';
CREATE INDEX IF NOT EXISTS ix_performers_available_type
    ON performers(type) WHERE status = 'available';
CREATE INDEX IF NOT EXISTS ix_payments_paid_created
    ON payments(created_at) WHERE status = 'paid';
CREATE INDEX IF NOT EXISTS ix_audit_events_action_id
    ON audit_events(action, id DESC);
CREATE INDEX IF NOT EXISTS ix_scooter_rentals_started
    ON scooter_rentals(started_at DESC);

INSERT INTO schema_versions(version) VALUES (12) ON CONFLICT DO NOTHING;
