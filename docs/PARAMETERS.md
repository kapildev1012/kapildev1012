# Physical numbers

Made by `node docs/build.js` from `twin/params.js`. 134 numbers: 16 datasheet, 93 estimate, 10 geometry, 11 paper, 4 physics.

**Estimates are guesses.** Nobody measured them on this drone. "Quoted from memory" means the paper was not opened again while writing this, so check the figure before you cite it. Any number can be changed per drone in the page (Health, Saved state, Physical numbers); each change is kept as a new version in `configuration_versions`.

| Name | Value | Unit | Kind | Source | Assumptions | Uncertainty | How to calibrate |
|---|---|---|---|---|---|---|---|
| `mass.motor` | 0.053 | kg | datasheet | [EMAX MT2213-935KV data table, 1045 propeller at 11.1 V](https://rcdrone.top/products/emax-mt2213-935kv-multicopter-brushless-motor) | With wires | ±3% | Weigh it |
| `mass.prop` | 0.014 | kg | datasheet | [1045 propeller, 14 g](https://aws.robu.in/?p=3249) | One 10 x 4.5 propeller | ±15% between brands | Weigh it |
| `mass.esc` | 0.025 | kg | estimate | Engineering estimate | 30 A opto ESC with wires | ±30% | Weigh it |
| `mass.battery` | 0.408 | kg | datasheet | [5300 mAh 3S LiPo pack datasheet (752-00017)](https://mm.digikey.com/Volume0/opasdata/d220001/medias/docus/2437/752-00017_Web.pdf) | 3S pack of about the same size | ±10% | Weigh it |
| `mass.fc` | 0.0593 | kg | datasheet | [PX4 docs, Holybro Pixhawk 6C](https://docs.px4.io/v1.16/en/flight_controller/pixhawk6c) | Aluminium case | ±2% | Weigh it |
| `geo.lever` | 0.17 | m | geometry | [DJI F450 frame: PA66+30GF arms, 282 g](https://www.bhphotovideo.com/c/product/1272299-REG/dji_cp_fq_000002_f450_arf_kit_with.html) | From the arm root to the motor | ±5% | Measure it |
| `geo.motorD` | 0.0279 | m | datasheet | [EMAX MT2213-935KV data table, 1045 propeller at 11.1 V](https://rcdrone.top/products/emax-mt2213-935kv-multicopter-brushless-motor) | – | ±1% | Measure it |
| `geo.motorL` | 0.026 | m | datasheet | [HobbyKing listing, MT2213-935KV Multistar](https://hobbyking.com/mt2213-935kv-multistar-motor-and-propeller-combo-10x4-5-cw-ccw.html) | Can only, without the shaft | ±4% | Measure it |
| `esc.r` | 0.012 | ohm | estimate | Engineering estimate | Two FETs, tracks and solder | ±50% | Four-wire resistance test |
| `esc.sw` | 0.015 | V per V | estimate | Engineering estimate | Switching loss as a share of voltage times current | ±60% | Power in minus power out on a bench |
| `esc.q` | 0.25 | W | estimate | Engineering estimate | Standing loss while running | ±50% | Current with the motor idling |
| `esc.t1` | 100 | °C | datasheet | [BLHeli_S manual, rev 16.x, thermal protection](https://bluerobotics.com/wp-content/uploads/2018/10/BLHeli_S-manual-SiLabs-Rev16.x.pdf) | The threshold can be set from 80 to 140 °C; power falls to 75, 50, 25 and 0% in steps of 5 °C | Setting | Read the setting |
| `esc.max` | 30 | A | estimate | Engineering estimate | Continuous rating of a common 30 A ESC | Set yours | Read the label |
| `wire.r` | 0.0025 | ohm | estimate | Engineering estimate | XT60 pair, 14 AWG leads and power module | ±40% | Voltage drop at a known current |
| `pdb.r` | 0.0008 | ohm | estimate | Engineering estimate | F450 bottom board tracks | ±50% | Voltage drop at a known current |
| `bec.eff` | 0.9 | – | estimate | Engineering estimate | 5 V step-down | ±4% | Power in against power out |
| `fc.w` | 1.9 | W | estimate | Engineering estimate | Processor and board, without the heater | ±30% | USB power meter |
| `gps.w` | 0.35 | W | estimate | Engineering estimate | M10 receiver and compass | ±40% | USB power meter |
| `cam.w` | 1.2 | W | estimate | Engineering estimate | Small FPV camera | ±50% | USB power meter |
| `reg.w` | 0.3 | W | estimate | Engineering estimate | Heat in the 3.3 V regulators | ±50% | Thermal camera |
| `imu.set` | 45 | °C | datasheet (quoted from memory) | [PX4 docs, Holybro Pixhawk 6C](https://docs.px4.io/v1.16/en/flight_controller/pixhawk6c) | The board heats its IMU; 45 °C is the usual ArduPilot target | ±5 °C | Read the parameter |
| `imu.heat` | 0.6 | W | estimate | Engineering estimate | Largest heater power | ±50% | Current step when it switches on |
| `c.wind` | 7 | J/K | estimate | Standard material data | 18 g of copper | ±25% | Cooling curve |
| `c.house` | 16 | J/K | estimate | Standard material data | 35 g of steel, magnets and aluminium | ±20% | Cooling curve |
| `c.esc` | 20 | J/K | estimate | Standard material data | 25 g, about 0.8 J/gK | ±30% | Cooling curve |
| `c.cell` | 125 | J/K | estimate | Standard material data | 0.12 kg a cell at about 1000 J/kgK | ±15% | Calorimeter, or a warm-up test |
| `c.pack` | 45 | J/K | estimate | Standard material data | Wrap, leads and plug | ±40% | Warm-up test |
| `c.fc` | 50 | J/K | estimate | Standard material data | 59 g | ±25% | Warm-up test |
| `c.imu` | 3 | J/K | estimate | Standard material data | Isolated IMU board | ±50% | Warm-up test |
| `c.gps` | 30 | J/K | estimate | Standard material data | 32 g | ±30% | Warm-up test |
| `c.cam` | 14 | J/K | estimate | Standard material data | 15 g | ±40% | Warm-up test |
| `c.small` | 8 | J/K | estimate | Standard material data | Regulators, 5 V converter | ±50% | Warm-up test |
| `c.pdb` | 40 | J/K | estimate | Standard material data | 40 g of glass-fibre board and copper | ±30% | Warm-up test |
| `c.wire` | 22 | J/K | estimate | Standard material data | 45 g of copper wire and plugs | ±40% | Warm-up test |
| `g.wh` | 0.9 | W/K | estimate | Engineering estimate | Winding through the stator to the can | ±40% | Heat step with a buried thermocouple |
| `g.ha` | 0.03 | W/K | estimate | Engineering estimate | Motor into a nylon arm | ±50% | Heat step |
| `g.cc` | 1.2 | W/K | estimate | Engineering estimate | Cell to cell, face to face | ±40% | Heat step |
| `g.cp` | 0.8 | W/K | estimate | Engineering estimate | Cell to wrap | ±40% | Heat step |
| `g.pp` | 0.15 | W/K | estimate | Engineering estimate | Pack to the bottom board | ±60% | Heat step |
| `g.fi` | 0.02 | W/K | estimate | Engineering estimate | IMU board to the autopilot, through its foam | ±50% | Heater duty cycle |
| `g.fr` | 0.25 | W/K | estimate | Engineering estimate | Regulators to the autopilot board | ±50% | Heat step |
| `a.esc` | 0.0036 | m² | geometry | Engineering estimate | 45 x 25 mm, both sides and edges | ±20% | Measure it |
| `a.pack` | 0.022 | m² | geometry | [5300 mAh 3S LiPo pack datasheet (752-00017)](https://mm.digikey.com/Volume0/opasdata/d220001/medias/docus/2437/752-00017_Web.pdf) | 137 x 42 x 32 mm | ±10% | Measure it |
| `a.fc` | 0.0107 | m² | geometry | [PX4 docs, Holybro Pixhawk 6C](https://docs.px4.io/v1.16/en/flight_controller/pixhawk6c) | 84.8 x 44 x 12.4 mm | ±5% | Measure it |
| `a.small` | 0.0015 | m² | geometry | Engineering estimate | – | ±40% | Measure it |
| `a.gps` | 0.005 | m² | geometry | Engineering estimate | 50 mm puck | ±20% | Measure it |
| `a.cam` | 0.0022 | m² | geometry | Engineering estimate | 19 mm cube | ±20% | Measure it |
| `a.pdb` | 0.012 | m² | geometry | [DJI F450 frame: PA66+30GF arms, 282 g](https://www.bhphotovideo.com/c/product/1272299-REG/dji_cp_fq_000002_f450_arf_kit_with.html) | Open part of the bottom board | ±30% | Measure it |
| `a.wire` | 0.006 | m² | geometry | Engineering estimate | – | ±40% | Measure it |
| `nu.k` | 0.01 | – | paper | [Heat Transfer Models and Measurements of Brushless DC Motors for Small UASs, Aerospace 11(5):401, 2024](https://doi.org/10.3390/aerospace11050401) | Nu = 0.01 AR^1.56 Rew^0.66 Re^0.39. Fitted for Re 20,000 to 40,000; this motor sees about 13,000, so it is used outside its range | ±41 on Nu in the paper | Motor temperature in a known airflow |
| `rad.eps` | 0.85 | – | physics | Standard material data | Dark plastic and painted metal | ±0.1 | Thermal camera against a thermocouple |
| `sun.alpha` | 0.7 | – | physics | Standard material data | Share of sunlight taken in | ±0.15 | Warm-up in the sun |
| `batt.ah` | 5 | Ah | datasheet | [Pixhawk 6C quadcopter build guide](https://github.com/Abhishek1010006/Quadcopter-Build-Using-Pixhwak6C) | 3S 5000 mAh, 11.1 V | ±4% | Slow full discharge |
| `batt.r0` | 0.0044 | ohm | estimate | Engineering estimate | Instant part of one cell. Listings give 3 to 9 mΩ a cell or pack | ±40% | Current pulse, voltage after 10 ms |
| `batt.r1` | 0.0023 | ohm | estimate | Engineering estimate | Slow part of one cell | ±50% | Current pulse, recovery curve |
| `batt.tau` | 20 | s | estimate | Engineering estimate | Time constant of the slow part | ±60% | Current pulse, recovery curve |
| `batt.vmax` | 4.2 | V | datasheet | [5300 mAh 3S LiPo pack datasheet (752-00017)](https://mm.digikey.com/Volume0/opasdata/d220001/medias/docus/2437/752-00017_Web.pdf) | – | ±0.05 V | Charger setting |
| `batt.vmin` | 3 | V | datasheet | [5300 mAh 3S LiPo pack datasheet (752-00017)](https://mm.digikey.com/Volume0/opasdata/d220001/medias/docus/2437/752-00017_Web.pdf) | Below this the cell is harmed | ±0.1 V | Maker |
| `batt.tmax` | 60 | °C | datasheet | [5300 mAh 3S LiPo pack datasheet (752-00017)](https://mm.digikey.com/Volume0/opasdata/d220001/medias/docus/2437/752-00017_Web.pdf) | Highest discharge temperature | Limit | Maker |
| `batt.chgMin` | 0 | °C | datasheet | [5300 mAh 3S LiPo pack datasheet (752-00017)](https://mm.digikey.com/Volume0/opasdata/d220001/medias/docus/2437/752-00017_Web.pdf) | Lowest charge temperature | Limit | Maker |
| `batt.chgMax` | 45 | °C | datasheet | [5300 mAh 3S LiPo pack datasheet (752-00017)](https://mm.digikey.com/Volume0/opasdata/d220001/medias/docus/2437/752-00017_Web.pdf) | Highest charge temperature | Limit | Maker |
| `batt.chgC` | 1 | C | datasheet | [5300 mAh 3S LiPo pack datasheet (752-00017)](https://mm.digikey.com/Volume0/opasdata/d220001/medias/docus/2437/752-00017_Web.pdf) | Charge current as a share of capacity | Limit | Charger setting |
| `batt.self` | 0.02 | per month at 20 °C | datasheet | [21700 5000 mAh pack datasheet](https://docs.rs-online.com/0e57/A700000015726491.pdf) | At most 2% a month; doubles every 10 °C | ±50% | Store it for a month |
| `batt.spread` | 0.006 | – | estimate | Engineering estimate | Difference between new cells of one pack | ±50% | Measure each cell |
| `age.cyc` | 2.1 | – | estimate | Engineering estimate | How much faster a hobby LiPo at 3 to 4 C ages than the paper’s cell at 1 C. Gives roughly 250 to 300 full cycles to 80% at 30 °C | ×2 either way | Capacity every 20 cycles |
| `age.ca` | 7543000 | – | paper (quoted from memory) | [Schmalstieg et al., A holistic aging model for Li(NiMnCo)O2 based 18650 batteries, J. Power Sources 257, 2014](https://doi.org/10.1016/j.jpowsour.2014.02.012) | Calendar loss: (a V − b) exp(−6976/T) t^0.75, t in days | Other cell chemistry | Stored cells |
| `age.cb` | 23750000 | – | paper (quoted from memory) | [Schmalstieg et al., A holistic aging model for Li(NiMnCo)O2 based 18650 batteries, J. Power Sources 257, 2014](https://doi.org/10.1016/j.jpowsour.2014.02.012) | See age.ca | Other cell chemistry | Stored cells |
| `age.ct` | 6976 | K | paper (quoted from memory) | [Schmalstieg et al., A holistic aging model for Li(NiMnCo)O2 based 18650 batteries, J. Power Sources 257, 2014](https://doi.org/10.1016/j.jpowsour.2014.02.012) | See age.ca | Other cell chemistry | Stored cells |
| `age.ba` | 0.007348 | – | paper (quoted from memory) | [Schmalstieg et al., A holistic aging model for Li(NiMnCo)O2 based 18650 batteries, J. Power Sources 257, 2014](https://doi.org/10.1016/j.jpowsour.2014.02.012) | Cycle loss: (a (V − 3.667)² + b + c DOD) √Ah for a 2.05 Ah cell | Other cell chemistry | Cycled cells |
| `age.bb` | 0.00076 | – | paper (quoted from memory) | [Schmalstieg et al., A holistic aging model for Li(NiMnCo)O2 based 18650 batteries, J. Power Sources 257, 2014](https://doi.org/10.1016/j.jpowsour.2014.02.012) | See age.ba | Other cell chemistry | Cycled cells |
| `age.bc` | 0.004081 | – | paper (quoted from memory) | [Schmalstieg et al., A holistic aging model for Li(NiMnCo)O2 based 18650 batteries, J. Power Sources 257, 2014](https://doi.org/10.1016/j.jpowsour.2014.02.012) | See age.ba | Other cell chemistry | Cycled cells |
| `age.rc` | 0.0002798 | per Ah | paper (quoted from memory) | [Schmalstieg et al., A holistic aging model for Li(NiMnCo)O2 based 18650 batteries, J. Power Sources 257, 2014](https://doi.org/10.1016/j.jpowsour.2014.02.012) | Resistance growth with depth of discharge, for a 2.05 Ah cell | Other cell chemistry | Cycled cells |
| `k.foot` | 9000 | N/m | estimate | Engineering estimate | Skid leg, bending | ±60% | Load and measure the bend |
| `k.hub` | 14000 | N/m | estimate | Engineering estimate | Arm tip, bending | ±50% | Load and measure the bend |
| `k.belly` | 60000 | N/m | estimate | Engineering estimate | Battery and bottom board | ±60% | Load and measure the bend |
| `gear.fy` | 170 | N | estimate | Engineering estimate | A skid leg starts to bend for good | ±50% | Load one until it stays bent |
| `gear.w` | 2.5 | J | estimate | Engineering estimate | Energy to break a skid leg | ±60% | Drop tests |
| `arm.my` | 26 | N m | estimate | [DJI F450 frame: PA66+30GF arms, 282 g](https://www.bhphotovideo.com/c/product/1272299-REG/dji_cp_fq_000002_f450_arf_kit_with.html) | PA66 with 30% glass at about 180 MPa and 145 mm³ section modulus | ±40% | Hang weight on the arm tip until it stays bent |
| `arm.w` | 4 | J | estimate | Engineering estimate | Energy to break an arm off | ±60% | Drop tests |
| `arm.sf` | 45 | MPa | estimate | Standard material data | Fatigue strength of the nylon at a million cycles | ±30% | Fatigue test |
| `arm.zm` | 145 | mm³ | estimate | Engineering estimate | Section modulus of the arm root | ±40% | Measure the section |
| `arm.m` | 10 | – | estimate | Standard material data | Slope of the fatigue curve | ±3 | Fatigue test |
| `plate.fy` | 420 | N | estimate | Engineering estimate | Centre plates start to crack | ±50% | Bend test |
| `plate.w` | 9 | J | estimate | Engineering estimate | Energy to break the centre plates | ±60% | Drop tests |
| `shaft.my` | 1.6 | N m | physics | [EMAX MT2213-935KV data table, 1045 propeller at 11.1 V](https://rcdrone.top/products/emax-mt2213-935kv-multicopter-brushless-motor) | 3 mm steel shaft at 600 MPa yield: σ π d³ / 32 | ±20% | Bend one in a vice |
| `shaft.h` | 0.012 | m | geometry | [EMAX MT2213-935KV data table, 1045 propeller at 11.1 V](https://rcdrone.top/products/emax-mt2213-935kv-multicopter-brushless-motor) | Propeller hub above the top bearing | ±20% | Measure it |
| `bearing.c0` | 130 | N | estimate | Standard material data | Static load rating of a small 3 mm bearing | ±40% | Bearing maker’s table |
| `prop.w` | 1.1 | J | estimate | Engineering estimate | Energy to break a nylon blade | ±60% | Drop-weight test on a blade |
| `prop.f` | 14 | N | estimate | Engineering estimate | Sideways load on a still blade that bends it for good | ±50% | Bend one |
| `g.fc` | 450 | g | estimate | Engineering estimate | Solder joints and crystals; the sensor chip itself takes far more | ±60% | Drop tests |
| `g.imu` | 90 | g | estimate | Engineering estimate | Calibration starts to shift. The ICM-42688-P survives 20,000 g, so it does not break | ±60% | Recalibrate after each hard landing |
| `g.gps` | 160 | g | estimate | Engineering estimate | The mast bends | ±60% | Drop tests |
| `g.cam` | 170 | g | estimate | Engineering estimate | Lens and mount | ±60% | Drop tests |
| `g.wire` | 130 | g | estimate | Engineering estimate | Plugs start to work loose | ±60% | Pull test after drops |
| `g.chute` | 220 | g | estimate | Engineering estimate | Release latch | ±60% | Drop tests |
| `g.batt` | 5 | J | paper | [Impact tests at 3, 5 and 7 J on lithium-ion cells, Batteries 12(6):217](https://www.mdpi.com/2313-0105/12/6/217) | Impacts of 3 to 7 J measurably harm a cell | ±50% | Capacity and resistance after drops |
| `batt.dent` | 0.06 | – | paper | [Zhu et al., capacity loss of pouch cells under mechanical indentation, J. Power Sources 465, 2020](https://doi.org/10.1016/j.jpowsour.2020.228314) | Capacity lost near the point of an internal short: 0.5 to 6% | Range from the paper | Capacity after drops |
| `wear.bearing` | 300 | h | estimate | Engineering estimate | Clean, balanced, at 40 °C. Dust, heat and vibration shorten it | ×3 either way | Free-spin time every 10 h |
| `wear.prop` | 150 | h | estimate | Engineering estimate | Edges wear, faster in rain and dust | ×3 either way | Thrust on a stand every 20 h |
| `wear.esc` | 2000 | h at 105 °C | estimate | Standard material data | Capacitor life; doubles for every 10 °C cooler | ×2 either way | Ripple on the supply |
| `wear.wire` | 400 | h | estimate | Engineering estimate | Plugs at 10 m/s² of vibration | ×3 either way | Plug resistance every 20 h |
| `wind.class` | 130 | °C | physics | IEC 60085 thermal classes and the 10-degree rule | Winding insulation class B, 20,000 h at that temperature | The maker does not state the class | Ask the maker |
| `wind.burn` | 200 | °C | estimate | Engineering estimate | Above this the varnish goes within minutes | ±25 °C | Destructive test |
| `mag.t` | 120 | °C | estimate | Standard material data | The magnets start to lose strength for good | ±30 °C | Back-EMF before and after |
| `vib.res` | 0.0000012 | kg m | estimate | Engineering estimate | Imbalance left in a new propeller | ×3 either way | Balancer |
| `vib.warn` | 30 | m/s² | paper (quoted from memory) | [ArduPilot docs, measuring vibration: below 30 m/s² is normal](https://ardupilot.org/copter/docs/common-measuring-vibration.html) | More than this and the estimate of position suffers | Rule of thumb | Vibration log |
| `inr.prop` | 125 | ₹ | estimate | Engineering estimate | Rough price in India for one | ±40% | Your own bills |
| `min.prop` | 5 | min | estimate | Engineering estimate | Bench time | ±50% | Time it |
| `inr.motor` | 950 | ₹ | estimate | Engineering estimate | Rough price in India for one | ±40% | Your own bills |
| `min.motor` | 30 | min | estimate | Engineering estimate | Bench time | ±50% | Time it |
| `inr.esc` | 700 | ₹ | estimate | Engineering estimate | Rough price in India for one | ±40% | Your own bills |
| `min.esc` | 40 | min | estimate | Engineering estimate | Bench time | ±50% | Time it |
| `inr.arm` | 180 | ₹ | estimate | Engineering estimate | Rough price in India for one | ±40% | Your own bills |
| `min.arm` | 35 | min | estimate | Engineering estimate | Bench time | ±50% | Time it |
| `inr.plates` | 450 | ₹ | estimate | Engineering estimate | Rough price in India for one | ±40% | Your own bills |
| `min.plates` | 90 | min | estimate | Engineering estimate | Bench time | ±50% | Time it |
| `inr.gear` | 250 | ₹ | estimate | Engineering estimate | Rough price in India for one | ±40% | Your own bills |
| `min.gear` | 15 | min | estimate | Engineering estimate | Bench time | ±50% | Time it |
| `inr.battery` | 3600 | ₹ | estimate | Engineering estimate | Rough price in India for one | ±40% | Your own bills |
| `min.battery` | 5 | min | estimate | Engineering estimate | Bench time | ±50% | Time it |
| `inr.fc` | 19500 | ₹ | estimate | Engineering estimate | Rough price in India for one | ±40% | Your own bills |
| `min.fc` | 60 | min | estimate | Engineering estimate | Bench time | ±50% | Time it |
| `inr.gps` | 4200 | ₹ | estimate | Engineering estimate | Rough price in India for one | ±40% | Your own bills |
| `min.gps` | 25 | min | estimate | Engineering estimate | Bench time | ±50% | Time it |
| `inr.camera` | 1800 | ₹ | estimate | Engineering estimate | Rough price in India for one | ±40% | Your own bills |
| `min.camera` | 20 | min | estimate | Engineering estimate | Bench time | ±50% | Time it |
| `inr.bec` | 450 | ₹ | estimate | Engineering estimate | Rough price in India for one | ±40% | Your own bills |
| `min.bec` | 25 | min | estimate | Engineering estimate | Bench time | ±50% | Time it |
| `inr.pdb` | 350 | ₹ | estimate | Engineering estimate | Rough price in India for one | ±40% | Your own bills |
| `min.pdb` | 60 | min | estimate | Engineering estimate | Bench time | ±50% | Time it |
| `inr.chute` | 6500 | ₹ | estimate | Engineering estimate | Rough price in India for one | ±40% | Your own bills |
| `min.chute` | 30 | min | estimate | Engineering estimate | Bench time | ±50% | Time it |
| `inr.wiring` | 200 | ₹ | estimate | Engineering estimate | Rough price in India for one | ±40% | Your own bills |
| `min.wiring` | 45 | min | estimate | Engineering estimate | Bench time | ±50% | Time it |

## Temperature limits, °C

| Part | Warning | Critical | Protection | Damage | Basis |
|---|---|---|---|---|---|
| MW | 90 | 115 | 130 | 200 | estimate, insulation class B assumed |
| MH | 70 | 90 | 105 | 120 | estimate, magnets |
| ESC | 75 | 95 | 100 | 140 | BLHeli_S protection steps |
| CELL | 45 | 55 | 60 | 80 | LiPo datasheet: 60 °C |
| PACK | 45 | 55 | 60 | 80 | LiPo datasheet: 60 °C |
| FC | 70 | 80 | 85 | 105 | Pixhawk 6C: 85 °C |
| IMU | 65 | 80 | 85 | 105 | ICM-42688-P: 85 °C |
| GPS | 70 | 80 | 85 | 105 | estimate |
| CAM | 60 | 75 | 85 | 105 | estimate |
| REG | 85 | 110 | 125 | 150 | estimate, silicon |
| PDB | 80 | 100 | 120 | 150 | estimate, glass-fibre board |
| BEC | 85 | 105 | 125 | 150 | estimate, silicon |
| WIRE | 60 | 80 | 95 | 130 | estimate, silicone wire and XT60 |
