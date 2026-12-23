# Database

SQLite in WAL mode, one file: `data/kamand.db`. Schema changes are numbered files in `server/migrations`, each applied once, in a transaction, after a backup. Their checksums are kept, so a changed old migration is noticed.

| Table | One row is |
|---|---|
| `drones` | a drone with its totals and place. Only one can be active per world; a unique index makes sure of it |
| `drone_components` | a part, now or earlier, by serial number |
| `component_damage` | one piece of damage: what, how much, why, when |
| `battery_packs`, `battery_cells` | a pack and its cells, retired ones included |
| `flight_sessions` | a flight |
| `telemetry_logs` | two seconds of the log at 10 rows a second, compressed |
| `crash_events` | a crash: report, contacts, and the 250 Hz rows |
| `thermal_history` | all 24 temperatures at one moment |
| `maintenance_records`, `repair_history` | a workshop job, and each part it changed |
| `environment_state` | the weather around the drone at the last save |
| `simulation_snapshots` | a complete save with its SHA-256 |
| `simulation_events` | anything worth a line |
| `configuration_versions` | the physical numbers of a drone, version by version |
| `settings`, `leases`, `schema_migrations` | limits, which window may write, schema history |

**A save** holds position, speed, attitude, rotation, motor speeds, the controller's memory, the sensor estimator, wind and random-number state, mission and waypoint, every part, cell and temperature, camera, weather and debris. It is taken every 2 s in the air, every 5 s on the ground, at every important event, and when the page closes. Events that matter are forced to disk before the server answers.

**Checks before a save is accepted.** It must be complete and possible, belong to this drone, carry a new number (a repeated one counts once), come from the window that holds the lease, and must not undo damage, wear, hours or totals. Only a workshop job, run by the server, may do that.

**Limits**, all under Health, Saved state: 40 newest saves plus one an hour for two days, 6 hours of the long log, 30 days of temperatures, 20,000 small events, detailed rows of the last 50 crashes. Flights, crash reports, repairs and parts are never trimmed.

**Backups** go to `data/backups`: at start if the last is older than 6 hours, every 6 hours, before a schema change and at a clean stop. Ten are kept.

**Safety.** The server listens on 127.0.0.1 only, refuses other host names and other sites' pages, and serves only the page's own files.
