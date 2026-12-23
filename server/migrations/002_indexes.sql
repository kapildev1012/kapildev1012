CREATE INDEX snapshots_by_drone ON simulation_snapshots(drone_id, id DESC);
CREATE INDEX telemetry_by_drone ON telemetry_logs(drone_id, id DESC);
CREATE INDEX thermal_by_drone ON thermal_history(drone_id, id DESC);
CREATE INDEX events_by_drone ON simulation_events(drone_id, id DESC);
CREATE INDEX damage_by_part ON component_damage(drone_id, component_id, id DESC);
CREATE INDEX flights_by_drone ON flight_sessions(drone_id, started_at DESC);
CREATE INDEX crashes_by_drone ON crash_events(drone_id, at DESC);
CREATE INDEX jobs_by_drone ON maintenance_records(drone_id, at DESC);
CREATE INDEX repairs_by_part ON repair_history(drone_id, component_id, id DESC);
