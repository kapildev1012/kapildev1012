# Validation and limits

Made by `node docs/build.js` from the last runs.

## What was tested

`node twin-tests.js`: 28 of 28 passed on Node v22.24.0, 2026-12-23. Tests 1 to 20 are the twenty in the brief.

| No. | Check | Result | What was measured |
|---|---|---|---|
| 1 | A broken propeller is still broken after the server restarts | pass | Killed the server outright; propeller 1 came back with 0% lift and the same serial, 1045-21824-001 |
| 2 | Battery charge survives closing the program | pass | 93.365% before and after |
| 3 | Charging gives back charge, not health | pass | 8 charges: charge back to 100%, health down to 97.62% |
| 4 | A hot motor cools gradually, on the ground and while closed | pass | 46.7 °C flying, 49.6 at landing, 34.8 four minutes later, 18.2 after 30 more with the power off |
| 5 | A damaged motor changes the flight | pass | Power 256 to 282 W, winding 43 to 88 °C, top speed 8349 to 6718 rpm |
| 6 | Replacing one part leaves every other fault alone | pass | Propeller 1 is new (1045-0011-034); 32 other parts and the battery are identical to the last digit |
| 7 | A crash does damage that fits its physics | pass | Falls of 0.15, 0.5, 1.5, 5, 15 m cost 0, 0, 25, 56, 65 points; 5 m landed at 9.57 m/s (free fall gives 9.89), skids first |
| 8 | Flight history survives a restart | pass | 1 flight, 19 s in the air, ending "Landed" |
| 9 | It wakes up where it was left | pass | Still at x -76, y -52, 9.17 m |
| 10 | A flight closed in the air comes back paused and goes on exactly | pass | P, PD, PID, MPC: ten more seconds from the save are identical to the last bit, controller memory included. Loading moves nothing |
| 11 | Damaged saves and a damaged file are survived, and reported | pass | Two bad saves skipped, then a wrecked file restored from backup, then no backup at all: it says so and refuses to invent a new drone |
| 12 | A factory reset makes a truly new drone | pass | F450-2026-46781 archived, F450-2026-28451 built: 100% health, all parts at air temperature, no shared serial numbers |
| 13 | The archived drone’s research data stays readable | pass | After the reset: its crash with 2,750 recorded rows, 11 damage entries, its flight and its last state |
| 14 | Recording and saving do not disturb the physics | pass | 40 s flown bit for bit the same with and without; the longest save took 11.9 ms, and in the page it runs outside the physics loop |
| 15 | The same start gives the same flight | pass | Two 60 s flights with wind, sensor noise and a chipped propeller: difference 0, the documented tolerance |
| 16 | Energy, current and heat add up | pass | Heat in, out and stored agree to 0.000%; charge drawn plus the 13.7 mAh lost to ageing equals what left the cell; sag 0.428 V against I·R 0.430 V; 29% of the electricity ends as heat in the parts |
| 17 | Earth and Mars use their own numbers | pass | Air 1.08 against 0.018 kg/m³; cooling 46 against 2.8 W/m²K; ten minutes after the same start a motor is 3.3 K above the air on Earth and 40.9 K on Mars |
| 18 | Refreshing the page never makes a second drone | pass | 12 first visits at once and 20 refreshes: one drone. The database itself refuses a second active one |
| 19 | Two windows cannot overwrite each other | pass | The second window only looks until it takes over; then the first one’s saves are refused. A repeated save counts once |
| 20 | A replay cannot touch the drone | pass | 2,750 rows replayed; the saved state is byte for byte the same |
| 21 | The record refuses health that comes from nowhere | pass | Refused: damage gone, battery healed, crash forgotten, part swapped, another drone, position lost |
| 22 | The server listens only to this computer and its own page | pass | Other host names, other sites and private files are turned away |
| 23 | Hardware readings are read only, off by default, and labelled | pass | MEASURED, SIMULATED and UNAVAILABLE are kept apart; there is no code that sends anything out |
| 24 | Every change of part is on file | pass | Old pack LIPO3S-07580-020 kept with 82.6% health and 0.25 cycles; the new one is LIPO3S-07580-034 |
| 25 | A pack ages the way packs do | pass | 91.4% after 50 full cycles, 87.9% after 100, 80% after 290. Half a year on the shelf full: 97.5% at 25 °C, 91.4% at 45 °C |
| 26 | The motor model agrees with the maker’s table | pass | EMAX MT2213 with a 1045 propeller at 11.1 V: thrust within 7%, power within 19% (the model uses a little more) |
| 27 | Migrations run once and are checked | pass | Schema 2, all 15 tables asked for, SQLite 3.54.1 in WAL mode, 1 backup |
| 28 | Logs stay within their limits | pass | 60 saves in, 5 kept; 60 small events in, 11 kept; the newest save is whole |

`node run-tests.js`: 109 of 109 older flight tests passed. They run without the drone record and prove that the flight physics did not change.

## Speed

On Intel(R) Xeon(R) Processor @ 2.30GHz, Node v22.24.0.

| What | Time |
|---|---|
| One physics step, PID, without the record | 8.0 µs |
| One physics step, PID, with the record | 8.6 µs, 0.43% of real time at 500 a second |
| One physics step, MPC, without the record | 10.3 µs |
| One physics step, MPC, with the record | 11.8 µs, 0.59% of real time at 500 a second |
| Taking a complete save | 0.98 ms |
| Its size | 96 kB |
| Loading it again | 1.53 ms |
| One save to the database: typical, slowest of 100 | 3.61 ms, 12.90 ms |
| The same for a crash, forced to disk | 4.98 ms, 6.77 ms |
| Reading the newest whole save, with its checksum | 0.90 ms |
| A full backup | 7 ms |

The physics runs in the page and the database in the server, so a save can never hold up a physics step.

## Compared with real measurements

Only one thing could be: the motor. Thrust and power of the MT2213 with a 1045 propeller follow the maker's table at 11.1 V within the errors in test 26. The model draws more power than the bench table, on purpose: the 1.35 loss factor was set so that a 1.2 kg quad hovers at the 15 A given in the build guide.

**Nothing else has been validated against a real drone.** Crash damage, wear, temperatures and battery ageing follow standard equations with mostly estimated numbers. Use them to learn and to compare, not to decide whether a real drone or battery is safe.

## Known limits

- **Impacts** are single contacts of a rigid body with springs in series. There is no finite-element model, no spread of strength between parts, and the electronics' shock limits are guesses.
- **Propeller strikes** use the blade's energy against one breaking energy. How a blade really breaks is not modelled.
- **Vibration** is worked out from imbalance once every 0.1 s. It feeds sensor noise, fatigue and wear, not the 500 Hz motion itself. The shaking you see is drawn a few times larger than life.
- **Heat** is one temperature per part. The motor cooling formula is used below the speeds it was fitted for.
- **Battery ageing** uses a paper on small NMC cells, scaled by a guess for hobby LiPos. Swelling, fire and thermal runaway are not modelled.
- **Water** damages wiring, autopilot and speed controllers once; it does not float or sink.
- **Position**: the save is taken every 2 s in the air and once more when the page closes. If the computer loses power you lose at most those 2 s.
- **Results are repeatable** to the last bit on the same machine and browser. Another browser may round sines differently, and a long flight then drifts apart.
- **ESTIMATED** is a label without a user so far: no model yet works out temperatures from real telemetry. Real readings show as MEASURED, everything else as SIMULATED, and parts without a heat model as UNAVAILABLE.
- **Life left** simply continues the wear so far. It is a rough guide.
- **Mars** has its own gas, gravity, sun and cooling numbers and can have its own drone in the database, but there is no Mars world to fly in: it was removed on request.
