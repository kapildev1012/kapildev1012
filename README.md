# Drone 2: IIT Kamand drone simulator

This is the copy for **advanced work**. It started as an exact copy of **Drone 1** (branch `drone-simulator`), which stays as the original. The two have separate code, saved drones and ports, set in `project.js`.

A 1.5 kg F450 quadcopter flying over the real IIT Mandi campus at Kamand. It is **one drone that lasts**: crashes, worn bearings, a tired battery, hot motors, repairs and flight history stay with it until you repair or replace that part, even after you close the page or restart the computer.

## Start it

You need [Node](https://nodejs.org) 22.13 or newer. There is nothing to install with npm.

- **Mac:** double-click `start.command`. If macOS blocks it, right-click it and choose Open.
- **Windows:** double-click `start.bat`.
- **Terminal:** `node server/server.js --open`, then http://127.0.0.1:8125/

| Option | What it does |
|---|---|
| `--port 8125` | Another port |
| `--data folder` | Another place for the database. The default is `data/` |
| `--open` | Opens the page in your browser |
| `--hardware` | Lets a real drone's sensors send readings in. Read only |

The drone's record is `data/kamand.db`, an ordinary SQLite file. Copy the `data` folder to move the drone to another computer.

**Without the server** the page still works, for example on a static web host. The drone then lives in that one browser (IndexedDB) under the same rules, and the page says so.

## What stays and what doesn't

| Button | Changes | Leaves alone |
|---|---|---|
| Resume simulation | Goes on from the last save | Everything |
| Stand it up, Carry to pad, Carry it there | Where it stands | Damage, wear, battery, heat |
| Recharge | Charge, heat, and a little battery age | Battery health never goes up |
| Replace or repair a part | That part | Every other part |
| Reset environment | Weather, time, trip | The drone |
| Create brand new drone | Everything. You must type the serial number | The old drone is archived with all its history |

Nothing repairs itself. If a save is damaged, the newest whole one is used and the page tells you. If the database file is damaged, the newest good backup takes its place and the damaged file is kept. If there is no backup, the page says so and does **not** quietly make a new drone.

## How it is put together

| Files | What they do |
|---|---|
| `sim.js`, `controllers.js`, `sensors.js` | Flight physics at 500 Hz, control at 250 Hz. P, PD, PID, MPC |
| `campus.js`, `campus3d.js`, `world.js`, `signs.js`, `game/`, `img/` | The campus and the 3D picture |
| `twin/twin.js` | The lasting drone: parts, crash damage, wear, workshop |
| `twin/battery.js`, `twin/thermal.js`, `twin/env.js` | Battery cells, temperatures, air and ground |
| `twin/params.js` | Every physical number with source and uncertainty |
| `twin/blackbox.js` | Flight recorder and crash investigation |
| `twin/keeper.js` | The rules both stores keep: health never goes up without a job |
| `twin/store.js`, `server/` | Browser store; server, database, migrations |
| `app.js`, `keep.js`, `health-tab.js`, `results-tab.js`, `lab.js`, `plot.js` | The page |
| `research/` | LQR, geometric, sliding mode, neural net and adaptive control, used only by the compare mode on copies |

More: [models and equations](docs/MODELS.md), [every number](docs/PARAMETERS.md), [database](docs/DATABASE.md), [validation and limits](docs/VALIDATION.md).

## Test it

```
npm test          # 109 flight tests, then 28 tests of the lasting drone with a real server
npm run bench     # speed on this computer
npm run docs      # rewrites PARAMETERS.md and VALIDATION.md from the code and the last runs
```

## Real hardware

With `--hardware`, a bridge on the same computer may `POST /api/hardware` with the key from `data/hardware.key`:

```
curl -X POST http://127.0.0.1:8125/api/hardware -H "content-type: application/json" \
     -H "x-key: $(cat data/hardware.key)" -d '{"parts":{"MOTOR_1":41.5},"nodes":{"ESC1":39.2},"volt":11.9,"amp":17.8}'
```

Those values show as MEASURED next to the SIMULATED ones. The simulator has no code that sends anything to a drone.

Simulated temperatures, damage and battery health are not measurements. Don't use them to decide whether a real drone or battery is safe.
