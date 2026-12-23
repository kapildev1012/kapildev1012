# Drone 2: IIT Kamand drone simulator (advanced work)

Drone 2 is the copy for **new and advanced work**. Drone 1 is the original and stays as it is: branch `drone-simulator`. Never push Drone 2 work to `drone-simulator` or `main`. Drone 2 lives on branch `drone-2`.

What it is: a 1.5 kg F450 quadcopter (Pixhawk 6C class) flying over the real IIT Mandi campus at Kamand, in plain JavaScript with three.js 0.180.0. No build step and no npm packages at run time. Read `README.md` for the file map, and `docs/MODELS.md`, `docs/PARAMETERS.md`, `docs/DATABASE.md`, `docs/VALIDATION.md` before changing physics or saving.

## Which copy is which

`project.js` holds the name, the key for saved drones in the browser and the local port (Drone 1: `kamand-drone`, 8124. Drone 2: `kamand-drone-2`, 8125). Keep these different, or the two drones' saved data will mix. The title and heading are in `index.html`.

## What the owner has asked for

- Only the IIT Kamand campus. No Mars and no missions on the page.
- Flight controllers on the page: only P, PD, PID and MPC. LQR, geometric, sliding mode, neural net and adaptive are used only by Results > Compare, on copies of the drone.
- Click anywhere and the drone flies there. Simple, compact map. Graphics set to High by default.
- Tabs: Map, Drone, World, Health, Results. Results shows the A, B, C, D matrices and MATLAB-style graphs of states, forces, rotation and thrust.
- Trips can be recorded as video.
- Plain, short wording.

## Rules that must keep holding

- One lasting drone. Damage, wear, battery health and hours never improve without a repair, and only typing the serial number makes a new drone. `twin/keeper.js` checks this in the browser and on the server.
- A save must come back identical to the last bit. Replay, compare and benchmarks work on copies and never touch the real drone.
- The local server answers only on 127.0.0.1. Nothing is ever sent to a real drone.
- Every physical number belongs in `twin/params.js` with its source and uncertainty. Say when a number is an estimate. Only the motor and propeller were compared with measured data.
- The page works at 390, 700 and 1440 px, in light and dark, with 44 px buttons and reduced motion. It loads code only from cdn.jsdelivr.net and uses no alert, confirm or prompt.
- Coordinates: simulation x north, y west, z up. In three.js that is (-y, z, -x). Campus north = x + 45, east = 48 - y.

## Checks

```
node run-tests.js     # 109 flight tests, about 50 s
node twin-tests.js    # 28 tests of the lasting drone with a real server, about 50 s
node bench.js         # speed of physics and saving
node docs/build.js    # rewrites PARAMETERS.md and VALIDATION.md
```

Then open the page at desktop and phone width and fly once.

## Where it runs

- On a computer: `npm start` (Node 22.13 or newer), http://127.0.0.1:8125/
- Online: https://raw.githack.com/kapildev1012/kapildev1012/drone-2/index.html follows this branch within minutes.
- Render: `render.yaml` and `docs/site.sh` are ready. The free plan's 25 projects are used up, so it needs one free slot first.
- Drone 1 is online at https://kamand-drone.onrender.com

## Known limits, good places to start

- Speed on a MacBook Air M2 (8 GB), from the time to draw one frame: High about 25 fps, Medium about 49, Low 60.
- Strength, heat and wear numbers are mostly estimates.
- The MATLAB script was checked with Python, not run in MATLAB.
- Not modelled: GPS delay, compass interference, attitude estimation errors. There is no live link to ArduPilot SITL.
