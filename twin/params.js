/* Every physical number the drone record uses, in one place, with where it came from.
   kind: datasheet  a maker or shop listing for this part or its direct equivalent
         paper      a published model or measurement
         physics    a constant or a formula's own coefficient
         geometry   measured from the airframe as it is drawn and flown here
         estimate   an engineering guess. Nobody has measured it on this drone. Calibrate it before trusting it
   seen: true when the number was read in the source while this was written; false when it is quoted from memory of that source.
   Works in the browser (window.TwinParams) and in Node. */
(function (root, make) { const node = typeof module === 'object' && module.exports, M = make(); if (node) module.exports = M; else root.TwinParams = M; })(typeof self !== 'undefined' ? self : this, function () {
  const SRC = {
    hk: ['HobbyKing listing, MT2213-935KV Multistar', 'https://hobbyking.com/mt2213-935kv-multistar-motor-and-propeller-combo-10x4-5-cw-ccw.html'],
    emax: ['EMAX MT2213-935KV data table, 1045 propeller at 11.1 V', 'https://rcdrone.top/products/emax-mt2213-935kv-multicopter-brushless-motor'],
    guide: ['Pixhawk 6C quadcopter build guide', 'https://github.com/Abhishek1010006/Quadcopter-Build-Using-Pixhwak6C'],
    px6c: ['PX4 docs, Holybro Pixhawk 6C', 'https://docs.px4.io/v1.16/en/flight_controller/pixhawk6c'],
    icm: ['TDK ICM-42688-P product brief', 'https://invensense.tdk.com/?p=8944'],
    nu: ['Heat Transfer Models and Measurements of Brushless DC Motors for Small UASs, Aerospace 11(5):401, 2024', 'https://doi.org/10.3390/aerospace11050401'],
    zuk: ['Zukauskas, cylinder in cross flow, as in Incropera, Fundamentals of Heat and Mass Transfer', ''],
    schm: ['Schmalstieg et al., A holistic aging model for Li(NiMnCo)O2 based 18650 batteries, J. Power Sources 257, 2014', 'https://doi.org/10.1016/j.jpowsour.2014.02.012'],
    lipo: ['5300 mAh 3S LiPo pack datasheet (752-00017)', 'https://mm.digikey.com/Volume0/opasdata/d220001/medias/docus/2437/752-00017_Web.pdf'],
    cell: ['5000 mAh LiPo cell specification 905590P', 'https://e2e.ti.com/cfs-file/__key/communityserver-discussions-components-files/196/LiPo-905590P5000_2D002D002D00_0611-2020.pdf'],
    ion: ['21700 5000 mAh pack datasheet', 'https://docs.rs-online.com/0e57/A700000015726491.pdf'],
    blh: ['BLHeli_S manual, rev 16.x, thermal protection', 'https://bluerobotics.com/wp-content/uploads/2018/10/BLHeli_S-manual-SiLabs-Rev16.x.pdf'],
    dent: ['Zhu et al., capacity loss of pouch cells under mechanical indentation, J. Power Sources 465, 2020', 'https://doi.org/10.1016/j.jpowsour.2020.228314'],
    drop: ['Impact tests at 3, 5 and 7 J on lithium-ion cells, Batteries 12(6):217', 'https://www.mdpi.com/2313-0105/12/6/217'],
    frame: ['DJI F450 frame: PA66+30GF arms, 282 g', 'https://www.bhphotovideo.com/c/product/1272299-REG/dji_cp_fq_000002_f450_arf_kit_with.html'],
    prop: ['1045 propeller, 14 g', 'https://aws.robu.in/?p=3249'],
    cut: ['Propeller damage detection in multirotor vehicles, arXiv 2410.05447', 'https://arxiv.org/pdf/2410.05447'],
    apvib: ['ArduPilot docs, measuring vibration: below 30 m/s² is normal', 'https://ardupilot.org/copter/docs/common-measuring-vibration.html'],
    iec: ['IEC 60085 thermal classes and the 10-degree rule', ''], std: ['Standard material data', ''], none: ['Engineering estimate', '']
  };
  const LIST = [], D = {};
  // key, value, unit, kind, source, assumption, uncertainty, how to calibrate, seen
  const P = (key, value, unit, kind, src, assume, unc, cal, seen = false) => { LIST.push({ key, value, unit, kind, source: SRC[src][0], url: SRC[src][1], assume, unc, cal, seen }); D[key] = value; };
  // mass and shape
  P('mass.motor', 0.053, 'kg', 'datasheet', 'emax', 'With wires', '±3%', 'Weigh it', true);
  P('mass.prop', 0.014, 'kg', 'datasheet', 'prop', 'One 10 x 4.5 propeller', '±15% between brands', 'Weigh it', true);
  P('mass.esc', 0.025, 'kg', 'estimate', 'none', '30 A opto ESC with wires', '±30%', 'Weigh it');
  P('mass.battery', 0.408, 'kg', 'datasheet', 'lipo', '3S pack of about the same size', '±10%', 'Weigh it', true);
  P('mass.fc', 0.0593, 'kg', 'datasheet', 'px6c', 'Aluminium case', '±2%', 'Weigh it', true);
  P('geo.lever', 0.17, 'm', 'geometry', 'frame', 'From the arm root to the motor', '±5%', 'Measure it');
  P('geo.motorD', 0.0279, 'm', 'datasheet', 'emax', '', '±1%', 'Measure it', true);
  P('geo.motorL', 0.026, 'm', 'datasheet', 'hk', 'Can only, without the shaft', '±4%', 'Measure it', true);
  // electrics
  P('esc.r', 0.012, 'ohm', 'estimate', 'none', 'Two FETs, tracks and solder', '±50%', 'Four-wire resistance test');
  P('esc.sw', 0.015, 'V per V', 'estimate', 'none', 'Switching loss as a share of voltage times current', '±60%', 'Power in minus power out on a bench');
  P('esc.q', 0.25, 'W', 'estimate', 'none', 'Standing loss while running', '±50%', 'Current with the motor idling');
  P('esc.t1', 100, '°C', 'datasheet', 'blh', 'The threshold can be set from 80 to 140 °C; power falls to 75, 50, 25 and 0% in steps of 5 °C', 'Setting', 'Read the setting', true);
  P('esc.max', 30, 'A', 'estimate', 'none', 'Continuous rating of a common 30 A ESC', 'Set yours', 'Read the label');
  P('wire.r', 0.0025, 'ohm', 'estimate', 'none', 'XT60 pair, 14 AWG leads and power module', '±40%', 'Voltage drop at a known current');
  P('pdb.r', 0.0008, 'ohm', 'estimate', 'none', 'F450 bottom board tracks', '±50%', 'Voltage drop at a known current');
  P('bec.eff', 0.9, '', 'estimate', 'none', '5 V step-down', '±4%', 'Power in against power out');
  P('fc.w', 1.9, 'W', 'estimate', 'none', 'Processor and board, without the heater', '±30%', 'USB power meter');
  P('gps.w', 0.35, 'W', 'estimate', 'none', 'M10 receiver and compass', '±40%', 'USB power meter');
  P('cam.w', 1.2, 'W', 'estimate', 'none', 'Small FPV camera', '±50%', 'USB power meter');
  P('reg.w', 0.3, 'W', 'estimate', 'none', 'Heat in the 3.3 V regulators', '±50%', 'Thermal camera');
  P('imu.set', 45, '°C', 'datasheet', 'px6c', 'The board heats its IMU; 45 °C is the usual ArduPilot target', '±5 °C', 'Read the parameter');
  P('imu.heat', 0.6, 'W', 'estimate', 'none', 'Largest heater power', '±50%', 'Current step when it switches on');
  // heat capacity, J/K
  P('c.wind', 7, 'J/K', 'estimate', 'std', '18 g of copper', '±25%', 'Cooling curve');
  P('c.house', 16, 'J/K', 'estimate', 'std', '35 g of steel, magnets and aluminium', '±20%', 'Cooling curve');
  P('c.esc', 20, 'J/K', 'estimate', 'std', '25 g, about 0.8 J/gK', '±30%', 'Cooling curve');
  P('c.cell', 125, 'J/K', 'estimate', 'std', '0.12 kg a cell at about 1000 J/kgK', '±15%', 'Calorimeter, or a warm-up test');
  P('c.pack', 45, 'J/K', 'estimate', 'std', 'Wrap, leads and plug', '±40%', 'Warm-up test');
  P('c.fc', 50, 'J/K', 'estimate', 'std', '59 g', '±25%', 'Warm-up test');
  P('c.imu', 3, 'J/K', 'estimate', 'std', 'Isolated IMU board', '±50%', 'Warm-up test');
  P('c.gps', 30, 'J/K', 'estimate', 'std', '32 g', '±30%', 'Warm-up test');
  P('c.cam', 14, 'J/K', 'estimate', 'std', '15 g', '±40%', 'Warm-up test');
  P('c.small', 8, 'J/K', 'estimate', 'std', 'Regulators, 5 V converter', '±50%', 'Warm-up test');
  P('c.pdb', 40, 'J/K', 'estimate', 'std', '40 g of glass-fibre board and copper', '±30%', 'Warm-up test');
  P('c.wire', 22, 'J/K', 'estimate', 'std', '45 g of copper wire and plugs', '±40%', 'Warm-up test');
  // conduction between parts, W/K
  P('g.wh', 0.9, 'W/K', 'estimate', 'none', 'Winding through the stator to the can', '±40%', 'Heat step with a buried thermocouple');
  P('g.ha', 0.03, 'W/K', 'estimate', 'none', 'Motor into a nylon arm', '±50%', 'Heat step');
  P('g.cc', 1.2, 'W/K', 'estimate', 'none', 'Cell to cell, face to face', '±40%', 'Heat step');
  P('g.cp', 0.8, 'W/K', 'estimate', 'none', 'Cell to wrap', '±40%', 'Heat step');
  P('g.pp', 0.15, 'W/K', 'estimate', 'none', 'Pack to the bottom board', '±60%', 'Heat step');
  P('g.fi', 0.02, 'W/K', 'estimate', 'none', 'IMU board to the autopilot, through its foam', '±50%', 'Heater duty cycle');
  P('g.fr', 0.25, 'W/K', 'estimate', 'none', 'Regulators to the autopilot board', '±50%', 'Heat step');
  // surfaces, m²
  P('a.esc', 0.0036, 'm²', 'geometry', 'none', '45 x 25 mm, both sides and edges', '±20%', 'Measure it');
  P('a.pack', 0.022, 'm²', 'geometry', 'lipo', '137 x 42 x 32 mm', '±10%', 'Measure it', true);
  P('a.fc', 0.0107, 'm²', 'geometry', 'px6c', '84.8 x 44 x 12.4 mm', '±5%', 'Measure it', true);
  P('a.small', 0.0015, 'm²', 'geometry', 'none', '', '±40%', 'Measure it');
  P('a.gps', 0.005, 'm²', 'geometry', 'none', '50 mm puck', '±20%', 'Measure it');
  P('a.cam', 0.0022, 'm²', 'geometry', 'none', '19 mm cube', '±20%', 'Measure it');
  P('a.pdb', 0.012, 'm²', 'geometry', 'frame', 'Open part of the bottom board', '±30%', 'Measure it');
  P('a.wire', 0.006, 'm²', 'geometry', 'none', '', '±40%', 'Measure it');
  P('nu.k', 0.01, '', 'paper', 'nu', 'Nu = 0.01 AR^1.56 Rew^0.66 Re^0.39. Fitted for Re 20,000 to 40,000; this motor sees about 13,000, so it is used outside its range', '±41 on Nu in the paper', 'Motor temperature in a known airflow', true);
  P('rad.eps', 0.85, '', 'physics', 'std', 'Dark plastic and painted metal', '±0.1', 'Thermal camera against a thermocouple');
  P('sun.alpha', 0.7, '', 'physics', 'std', 'Share of sunlight taken in', '±0.15', 'Warm-up in the sun');
  // battery
  P('batt.ah', 5, 'Ah', 'datasheet', 'guide', '3S 5000 mAh, 11.1 V', '±4%', 'Slow full discharge', true);
  P('batt.r0', 0.0044, 'ohm', 'estimate', 'none', 'Instant part of one cell. Listings give 3 to 9 mΩ a cell or pack', '±40%', 'Current pulse, voltage after 10 ms');
  P('batt.r1', 0.0023, 'ohm', 'estimate', 'none', 'Slow part of one cell', '±50%', 'Current pulse, recovery curve');
  P('batt.tau', 20, 's', 'estimate', 'none', 'Time constant of the slow part', '±60%', 'Current pulse, recovery curve');
  P('batt.vmax', 4.2, 'V', 'datasheet', 'lipo', '', '±0.05 V', 'Charger setting', true);
  P('batt.vmin', 3, 'V', 'datasheet', 'lipo', 'Below this the cell is harmed', '±0.1 V', 'Maker', true);
  P('batt.tmax', 60, '°C', 'datasheet', 'lipo', 'Highest discharge temperature', 'Limit', 'Maker', true);
  P('batt.chgMin', 0, '°C', 'datasheet', 'lipo', 'Lowest charge temperature', 'Limit', 'Maker', true);
  P('batt.chgMax', 45, '°C', 'datasheet', 'lipo', 'Highest charge temperature', 'Limit', 'Maker', true);
  P('batt.chgC', 1, 'C', 'datasheet', 'lipo', 'Charge current as a share of capacity', 'Limit', 'Charger setting', true);
  P('batt.self', 0.02, 'per month at 20 °C', 'datasheet', 'ion', 'At most 2% a month; doubles every 10 °C', '±50%', 'Store it for a month', true);
  P('batt.spread', 0.006, '', 'estimate', 'none', 'Difference between new cells of one pack', '±50%', 'Measure each cell');
  P('age.cyc', 2.1, '', 'estimate', 'none', 'How much faster a hobby LiPo at 3 to 4 C ages than the paper’s cell at 1 C. Gives roughly 250 to 300 full cycles to 80% at 30 °C', '×2 either way', 'Capacity every 20 cycles');
  P('age.ca', 7.543e6, '', 'paper', 'schm', 'Calendar loss: (a V − b) exp(−6976/T) t^0.75, t in days', 'Other cell chemistry', 'Stored cells'); P('age.cb', 23.75e6, '', 'paper', 'schm', 'See age.ca', 'Other cell chemistry', 'Stored cells'); P('age.ct', 6976, 'K', 'paper', 'schm', 'See age.ca', 'Other cell chemistry', 'Stored cells');
  P('age.ba', 7.348e-3, '', 'paper', 'schm', 'Cycle loss: (a (V − 3.667)² + b + c DOD) √Ah for a 2.05 Ah cell', 'Other cell chemistry', 'Cycled cells'); P('age.bb', 7.6e-4, '', 'paper', 'schm', 'See age.ba', 'Other cell chemistry', 'Cycled cells'); P('age.bc', 4.081e-3, '', 'paper', 'schm', 'See age.ba', 'Other cell chemistry', 'Cycled cells');
  P('age.rc', 2.798e-4, 'per Ah', 'paper', 'schm', 'Resistance growth with depth of discharge, for a 2.05 Ah cell', 'Other cell chemistry', 'Cycled cells');
  // strength and stiffness
  P('k.foot', 9000, 'N/m', 'estimate', 'none', 'Skid leg, bending', '±60%', 'Load and measure the bend');
  P('k.hub', 14000, 'N/m', 'estimate', 'none', 'Arm tip, bending', '±50%', 'Load and measure the bend');
  P('k.belly', 60000, 'N/m', 'estimate', 'none', 'Battery and bottom board', '±60%', 'Load and measure the bend');
  P('gear.fy', 170, 'N', 'estimate', 'none', 'A skid leg starts to bend for good', '±50%', 'Load one until it stays bent');
  P('gear.w', 2.5, 'J', 'estimate', 'none', 'Energy to break a skid leg', '±60%', 'Drop tests');
  P('arm.my', 26, 'N m', 'estimate', 'frame', 'PA66 with 30% glass at about 180 MPa and 145 mm³ section modulus', '±40%', 'Hang weight on the arm tip until it stays bent');
  P('arm.w', 4, 'J', 'estimate', 'none', 'Energy to break an arm off', '±60%', 'Drop tests');
  P('arm.sf', 45, 'MPa', 'estimate', 'std', 'Fatigue strength of the nylon at a million cycles', '±30%', 'Fatigue test');
  P('arm.zm', 145, 'mm³', 'estimate', 'none', 'Section modulus of the arm root', '±40%', 'Measure the section');
  P('arm.m', 10, '', 'estimate', 'std', 'Slope of the fatigue curve', '±3', 'Fatigue test');
  P('plate.fy', 420, 'N', 'estimate', 'none', 'Centre plates start to crack', '±50%', 'Bend test');
  P('plate.w', 9, 'J', 'estimate', 'none', 'Energy to break the centre plates', '±60%', 'Drop tests');
  P('shaft.my', 1.6, 'N m', 'physics', 'emax', '3 mm steel shaft at 600 MPa yield: σ π d³ / 32', '±20%', 'Bend one in a vice');
  P('shaft.h', 0.012, 'm', 'geometry', 'emax', 'Propeller hub above the top bearing', '±20%', 'Measure it');
  P('bearing.c0', 130, 'N', 'estimate', 'std', 'Static load rating of a small 3 mm bearing', '±40%', 'Bearing maker’s table');
  P('prop.w', 1.1, 'J', 'estimate', 'none', 'Energy to break a nylon blade', '±60%', 'Drop-weight test on a blade');
  P('prop.f', 14, 'N', 'estimate', 'none', 'Sideways load on a still blade that bends it for good', '±50%', 'Bend one');
  P('g.fc', 450, 'g', 'estimate', 'none', 'Solder joints and crystals; the sensor chip itself takes far more', '±60%', 'Drop tests');
  P('g.imu', 90, 'g', 'estimate', 'none', 'Calibration starts to shift. The ICM-42688-P survives 20,000 g, so it does not break', '±60%', 'Recalibrate after each hard landing', true);
  P('g.gps', 160, 'g', 'estimate', 'none', 'The mast bends', '±60%', 'Drop tests');
  P('g.cam', 170, 'g', 'estimate', 'none', 'Lens and mount', '±60%', 'Drop tests');
  P('g.wire', 130, 'g', 'estimate', 'none', 'Plugs start to work loose', '±60%', 'Pull test after drops');
  P('g.chute', 220, 'g', 'estimate', 'none', 'Release latch', '±60%', 'Drop tests');
  P('g.batt', 5, 'J', 'paper', 'drop', 'Impacts of 3 to 7 J measurably harm a cell', '±50%', 'Capacity and resistance after drops', true);
  P('batt.dent', 0.06, '', 'paper', 'dent', 'Capacity lost near the point of an internal short: 0.5 to 6%', 'Range from the paper', 'Capacity after drops', true);
  // wear
  P('wear.bearing', 300, 'h', 'estimate', 'none', 'Clean, balanced, at 40 °C. Dust, heat and vibration shorten it', '×3 either way', 'Free-spin time every 10 h');
  P('wear.prop', 150, 'h', 'estimate', 'none', 'Edges wear, faster in rain and dust', '×3 either way', 'Thrust on a stand every 20 h');
  P('wear.esc', 2000, 'h at 105 °C', 'estimate', 'std', 'Capacitor life; doubles for every 10 °C cooler', '×2 either way', 'Ripple on the supply');
  P('wear.wire', 400, 'h', 'estimate', 'none', 'Plugs at 10 m/s² of vibration', '×3 either way', 'Plug resistance every 20 h');
  P('wind.class', 130, '°C', 'physics', 'iec', 'Winding insulation class B, 20,000 h at that temperature', 'The maker does not state the class', 'Ask the maker');
  P('wind.burn', 200, '°C', 'estimate', 'none', 'Above this the varnish goes within minutes', '±25 °C', 'Destructive test');
  P('mag.t', 120, '°C', 'estimate', 'std', 'The magnets start to lose strength for good', '±30 °C', 'Back-EMF before and after');
  P('vib.res', 1.2e-6, 'kg m', 'estimate', 'none', 'Imbalance left in a new propeller', '×3 either way', 'Balancer');
  P('vib.warn', 30, 'm/s²', 'paper', 'apvib', 'More than this and the estimate of position suffers', 'Rule of thumb', 'Vibration log');
  // what maintenance costs, rupees and minutes
  for (const [k, v, t] of [['prop', 125, 5], ['motor', 950, 30], ['esc', 700, 40], ['arm', 180, 35], ['plates', 450, 90], ['gear', 250, 15], ['battery', 3600, 5], ['fc', 19500, 60], ['gps', 4200, 25], ['camera', 1800, 20], ['bec', 450, 25], ['pdb', 350, 60], ['chute', 6500, 30], ['wiring', 200, 45]]) { P('inr.' + k, v, '₹', 'estimate', k === 'prop' ? 'none' : 'none', 'Rough price in India for one', '±40%', 'Your own bills'); P('min.' + k, t, 'min', 'estimate', 'none', 'Bench time', '±50%', 'Time it'); }
  // values with a drone's own settings on top: K('motor.rm')
  const table = over => { const o = Object.assign(Object.create(null), D); for (const k in over || {}) if (k in o && isFinite(over[k])) o[k] = +over[k]; return o; };
  const markdown = () => '| Name | Value | Unit | Kind | Source | Assumptions | Uncertainty | How to calibrate |\n|---|---|---|---|---|---|---|---|\n' + LIST.map(p => `| \`${p.key}\` | ${p.value} | ${p.unit || '–'} | ${p.kind}${/paper|datasheet/.test(p.kind) && !p.seen ? ' (quoted from memory)' : ''} | ${p.url ? `[${p.source}](${p.url})` : p.source} | ${p.assume || '–'} | ${p.unc} | ${p.cal} |`).join('\n');
  return { LIST, DEFAULTS: D, SRC, table, markdown };
});
