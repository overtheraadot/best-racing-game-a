// Neon Harbor Sprint — every tuning number, colour and track shape in one place.
// The world is a fixed harbour seen from above; the renderer scales it to the window,
// so no rule below depends on the screen size.

export const WORLD = { width: 3800, height: 2600 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display rate. */
export const STEP = 1 / 60;

/** A race is this many laps of the harbour circuit. */
export const LAPS = 3;

/** How many cars line up on the grid, the player included. */
export const FIELD_SIZE = 6;

/** The circuit's control points, in world units, clockwise from the south straight. */
export const CONTROL_POINTS = [
  [500, 2080],
  [1100, 2080],
  [1700, 2080],
  [2400, 2080],
  [3050, 2060],
  [3350, 1900],
  [3400, 1600],
  [3250, 1330],
  [2900, 1220],
  [2450, 1080],
  [2050, 1320],
  [1650, 1080],
  [1150, 1200],
  [650, 1330],
  [380, 1560],
  [360, 1850],
];

/** Samples per spline segment when the centreline is baked. */
export const SAMPLES_PER_SEGMENT = 24;

/** Half the road's width, in world units. */
export const ROAD_HALF_WIDTH = 95;

/** The loading-dock jump: centreline x-range on the south straight where the road
 *  leaps a canal. A car crossing it fast enough goes airborne. */
export const JUMP = { xMin: 1480, xMax: 1920, minSpeed: 360, airTime: 0.85 };

/** Player car tuning. Speeds are world units per second. */
export const PLAYER = {
  length: 46,
  width: 24,
  engine: 520,
  brake: 900,
  maxSpeed: 640,
  reverseMax: 140,
  steerRate: 2.6,
  grip: 7.5,
  driftGrip: 2.1,
  driftSteer: 1.45,
  offRoadDrag: 1.9,
  offRoadMax: 260,
};

/** Rival tuning: each rival gets a skill multiplier on these base numbers. */
export const RIVAL = {
  length: 46,
  width: 24,
  engine: 500,
  brake: 850,
  maxSpeed: 600,
  steerRate: 2.4,
  grip: 7.0,
  offRoadDrag: 1.9,
  offRoadMax: 250,
};

/** The six grid cars: the player is #7 in neon cyan; rivals get their own colours. */
export const CARS = [
  { name: 'YOU', color: '#22e6ff', glow: '#0aa8c4', number: 7 },
  { name: 'VEX', color: '#ff2e63', glow: '#c40e42', number: 11 },
  { name: 'ORIN', color: '#ffd319', glow: '#c49a00', number: 23 },
  { name: 'MIRA', color: '#7dff5e', glow: '#3fae1e', number: 42 },
  { name: 'KOBO', color: '#ff8a00', glow: '#c45f00', number: 5 },
  { name: 'LUMEN', color: '#c77dff', glow: '#8a3fd1', number: 88 },
];

/** Rival skill: top speed and cornering nerve, 1.0 is the fastest. */
export const RIVAL_SKILL = [0.99, 0.97, 0.95, 0.93, 0.90];

/** Countdown lights: seconds each red light stays up before the green. */
export const LIGHTS = { step: 0.8, hold: 0.4 };

export const PALETTE = {
  water: '#04101d',
  waterDeep: '#020a14',
  dock: '#1a2230',
  dockEdge: '#2c3a52',
  asphalt: '#232833',
  asphaltEdge: '#39415a',
  kerbRed: '#ff3b4e',
  kerbWhite: '#e8ecf2',
  lineCyan: '#22e6ff',
  lineMagenta: '#ff2e88',
  centreDash: '#8a94a8',
  containerA: '#ff5d3b',
  containerB: '#2ec4b6',
  containerC: '#ffd319',
  containerD: '#7b61ff',
  crane: '#141c29',
  cityGlow: '#0e2a4a',
  text: '#eef4ff',
  muted: '#93a1b8',
  gold: '#ffd319',
  panel: 'rgba(6, 14, 26, 0.72)',
  panelBorder: 'rgba(120, 200, 255, 0.35)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** Where the best lap is kept between visits (this browser only). */
export const BEST_KEY = 'neon-harbor-sprint.best-lap';
