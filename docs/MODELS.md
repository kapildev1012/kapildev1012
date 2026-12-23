# Models and equations

Everything here changes the flight. No value is made up for the display. The numbers are in [PARAMETERS.md](PARAMETERS.md); what was and was not checked is in [VALIDATION.md](VALIDATION.md).

## Order of work

| Rate | What |
|---|---|
| 500 Hz | Rotors, forces, contact, motion, battery current and cell voltage |
| 250 Hz | Sensors, controller, flight recorder |
| 10 Hz | Heat, battery ageing, wear, vibration, and the effect of all that on the physics |
| On contact | Crash damage |

`twin.apply()` turns the state of the parts into a small set of effects (`sim.fx`): lift and drag of each propeller, winding resistance, friction, power limit, thrust direction, leg length, sensor errors, power cut. The controllers never see the damage. They feel it.

## Rotors and motors

Thrust `T = ct ρ A (ωR)²`, torque `Q = cq ρ A (ωR)² R`. Current `I = Q·kv + I₀`. Electrical power `P = 1.35 (Qω + I²R)`; the factor covers speed controller, wiring and real-propeller losses.

| Damage | Effect |
|---|---|
| Chip that costs a share `c` of the lift | lift × (1 − c), drag torque × (1 − c)^0.8, so the same lift costs more power |
| Winding temperature | `R = R₂₀ (1 + 0.00393 (T − 20))` |
| Winding damage `d`, weak magnets `m` | R × (1 + 1.5 d) / (1 − 0.4 m)² |
| Worn bearings `b`, bent shaft `s` | I₀ × (1 + 4 b + 1.5 s) |
| Arm bent by θ, twisted by φ | thrust along `[−sinθ r̂ ∓ sinφ t̂, cosθ cosφ]` from the moved hub, which also adds yaw torque |

## Vibration

Each rotor pushes with `F = u ω²`, where `u` is its imbalance in kg·m: what is left in a new propeller, plus the missing mass times its radius. The four add as root sum of squares over the mass. Vibration above 3 m/s² adds noise to the accelerometers and speeds up wear of bearings, plugs and arms.

## Battery

Three cells in series, each with charge `q`, capacity `C`, instant resistance `R₀`, slow resistance `R₁` and time constant τ:

```
V = OCV(q/C) − I R₀ − v₁      dv₁/dt = (I R₁ − v₁)/τ      dq/dt = −I/3600
```

`I` solves `P = I (ΣOCV − Σv₁ − I ΣR₀)`. Cold raises the resistance by 4% and hides 0.8% of the capacity for each degree below 20 °C. The weakest cell decides when the pack is empty.

Ageing after Schmalstieg et al. (2014), continued step by step from wherever the cell already is:

```
standing:  loss = (7.543·10⁶ V − 23.75·10⁶) e^(−6976/T) t^0.75          t in days
cycling:   loss = (7.348·10⁻³ (V − 3.667)² + 7.6·10⁻⁴ + 4.081·10⁻³ DOD) √Ah × rate and heat factors
```

Below 3.0 V a cell loses extra capacity. A blow takes capacity and adds resistance and self-discharge. Charging is constant current at 1 C, then constant voltage, then balancing, with its own heat and ageing. It is refused when the pack is too hot, too cold, dented or flat. Sources for the harm done by impacts: Zhu et al. (2020), 0.5 to 6% capacity lost near an internal short; tests at 3 to 7 J.

## Heat

24 nodes: four windings, four motor housings, four speed controllers, three cells, pack, autopilot, IMU, GPS, camera, regulators, power board, 5 V converter, wiring. For each:

```
C dT/dt = P_made − Σ G (T − T_neighbour) − h A (T − T_air) − ε σ A (T⁴ − T_around⁴) + α A S
```

- Windings: `I²R(T)`. Housings: friction and iron loss `I₀ ω / kv`. Speed controllers: `I²R + k V I + standing loss`. Wiring and board: `I²R`. IMU: its own heater, aiming at 45 °C.
- Forced convection: `Nu = 0.26 Re^0.6 Pr^0.37` (Zukauskas); for the motors `Nu = 0.01 AR^1.56 Reω^0.66 Re^0.39` (Aerospace 11(5):401) when that is larger. Natural convection: `Nu = 0.36 + 0.52 Ra^¼`. The two are combined as the cube root of the sum of cubes.
- Air speed at the motors is the rotor's own wash, `√(T/2ρA)`, plus the flight speed. Viscosity follows Sutherland's law. Damp air is lighter. Dust insulates a little.
- The step is implicit in each node's own temperature, and the exchange between nodes is corrected so that energy adds up exactly.

Speed controllers cut power to 75, 50, 25 and about 0% in 5 °C steps from 100 °C, as BLHeli_S does. Hot windings lose insulation life twice as fast for every 10 °C over their class. Hot magnets weaken for good.

## Contact and crash damage

For a contact at body point `r` with normal `n` and speed `v`:

```
effective mass   1/mₑ = 1/m + (r×n)·I⁻¹(r×n)
into the surface vₙ = −v·n        energy E = ½ mₑ vₙ²       impulse J = (1 + e) mₑ vₙ
stiffness        1/k = 1/k_surface + 1/k_part
elastic peak     F = vₙ √(k mₑ)       contact time π √(mₑ/k)
```

If `F` passes the part's strength `Fy`, the part bends at that force and takes up `W = E − Fy²/2k`. When it runs out of room, the force rises again. `W` over the breaking energy is the damage; past 1 the part breaks off and takes that energy out of the fall. Parts fail in the order in which the rising force reaches their strength.

| Part hit | Next in line |
|---|---|
| Skid | bends or breaks; then the bottom board and the battery hit the ground |
| Arm at the motor | cracks, bends by `W/My`, or tears off; the shaft bends from the sideways load, the bearings dent from the load along it |
| Turning propeller | blade energy `½Jω²` times how hard the surface is, against its breaking energy |

The jolt `F/m` reaches everything else: the IMU's calibration shifts, the mast and camera mount bend, plugs work loose, the latch of the parachute can fail. Surfaces are read from the campus map: concrete, asphalt, grass, soil, rock, sand, water, roof, wall, trunk, branches.

## Wear

Miner's rule with a Basquin curve for the arms, `N = 10⁶ (σ_f/σ)^10`. Bearings: hours × 2^((T−40)/15) × (1 + (vibration/15)²) × (1 + 3 dust). Capacitors in the speed controllers: life doubles for every 10 °C cooler. Propeller edges: hours, dust and rain. Dust gathers when it hovers low over loose ground.

## Health

`health = Π (1 − weight × damage)` over everything wrong with a part. It is a summary. The physics uses the damage itself. The overall figure is half the average and half the weakest part it can't fly without, so one dead part can't hide behind thirty good ones.

## Crash investigation

The last 20 s are kept at 250 rows a second, 66 signals. After a crash, 8 s before it and up to 11 s after are stored. **Recorded facts** come straight from the rows and the contacts. **Probable cause** is a set of rules scored on those rows: a rotor lost before the impact, an obstacle, an empty battery, GPS, compass or radio lost, a hot speed controller cutting power, motors at their limit, strong wind, motors off, hand flying. Confidence is high only when one cause scores above 0.8 and leads the next by more than 0.1.

## Calibrating it with real flights

1. Weigh the parts and set `mass.*`, then hover indoors for two minutes and log voltage, current and motor temperature.
2. Set `batt.r0` and `batt.r1` from a current step, and `batt.ah` from a slow full discharge.
3. Set `g.wh` and `c.wind` from how the motors warm and cool.
4. Hang weights on a spare arm until it stays bent and set `arm.my`.
5. Enter them under Health, Saved state, Physical numbers. Each change is a new version, so results can be traced to the numbers behind them.

## References

- J. Schmalstieg, S. Käbitz, M. Ecker, D. U. Sauer, A holistic aging model for Li(NiMnCo)O₂ based 18650 lithium-ion batteries, *J. Power Sources* 257, 2014. https://doi.org/10.1016/j.jpowsour.2014.02.012
- Heat Transfer Models and Measurements of Brushless DC Motors for Small UASs, *Aerospace* 11(5):401, 2024. https://doi.org/10.3390/aerospace11050401
- X. Zhu et al., Investigation on capacity loss mechanisms of lithium-ion pouch cells under mechanical indentation conditions, *J. Power Sources* 465, 2020. https://doi.org/10.1016/j.jpowsour.2020.228314
- Impact damage and performance of lithium-ion cells at 3, 5 and 7 J, *Batteries* 12(6):217. https://www.mdpi.com/2313-0105/12/6/217
- Propeller damage detection, classification and estimation in multirotor vehicles, arXiv:2410.05447
- F. P. Incropera, D. P. DeWitt, *Fundamentals of Heat and Mass Transfer* (Zukauskas and natural convection correlations)
- Maker data: EMAX MT2213 thrust table, Holybro Pixhawk 6C (PX4 docs), TDK ICM-42688-P, BLHeli_S manual. Links in PARAMETERS.md
