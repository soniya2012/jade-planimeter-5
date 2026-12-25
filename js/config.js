export const COLORS = {
  background: '#081310',
  skyTop: '#06100f',
  skyMid: '#0c211d',
  skyHorizon: '#16352d',
  mist: 'rgba(110, 231, 183, 0.08)',
  mountainFar: '#0b1e1a',
  mountainNear: '#0e2822',

  stoneBase: '#27302d',
  stoneLight: '#3d4944',
  stoneDark: '#171f1c',
  stoneEdge: 'rgba(198, 206, 196, 0.22)',
  stoneShadow: 'rgba(2, 7, 6, 0.55)',

  jadeTileA: '#12332a',
  jadeTileB: '#0f2b23',
  jadeTileHighlight: 'rgba(110, 231, 183, 0.12)',
  jadeTileInlay: 'rgba(212, 175, 55, 0.16)',

  gold: '#d4af37',
  goldSoft: 'rgba(212, 175, 55, 0.45)',
  lanternGlow: 'rgba(251, 191, 36, 0.22)',
  petal: 'rgba(248, 198, 210, 0.55)',

  gridMinor: 'rgba(52, 211, 153, 0.07)',
  gridMajor: 'rgba(212, 175, 55, 0.18)',
  axis: 'rgba(212, 175, 55, 0.34)',
  crosshair: 'rgba(110, 231, 183, 0.32)',

  polyFill: 'rgba(16, 185, 129, 0.22)',
  polyStroke: '#6ee7b7',
  rubberBand: 'rgba(251, 191, 36, 0.72)',

  vertexFill: '#0b1412',
  vertexStroke: '#6ee7b7',
  vertexHover: '#fbbf24',
  vertexFirst: '#fde68a',

  centroid: '#fbbf24',
  armPrimary: 'rgba(212, 175, 55, 0.65)',
  armSecondary: 'rgba(110, 231, 183, 0.5)',
  armPivot: '#d4af37',
};

export const GRID = {
  minorSpacing: 20, // world pixels
  majorEvery: 5,
};

export const COURTYARD = {
  startX: -360,
  startY: -200,
  cols: 18,
  rows: 10,
  tile: GRID.minorSpacing * 2, // 40px jade tiles
};

export const LEVEL_2_GARDEN_BOUNDS = {
  minX: -220,
  minY: -180,
  maxX: 220,
  maxY: 180,
};

export const LEVEL_3_GARDEN_BOUNDS = {
  minX: -230,
  minY: -180,
  maxX: 230,
  maxY: 180,
};

export const SPOTLIGHT = {
  radius: 390,
  halfAngle: Math.PI / 4,
  rotationSpeed: 0.55,
  darkness: 0.82,
};

export const COUNTERWEIGHTS = [
  {
    id: 'north-counterweight',
    baseX: 0,
    baseY: -128,
    travelX: 178,
    travelY: 8,
    speed: 0.68,
    phase: 0,
    radius: 22,
    collisionRadius: 32,
  },
  {
    id: 'south-counterweight',
    baseX: 0,
    baseY: 128,
    travelX: 178,
    travelY: 8,
    speed: 0.52,
    phase: Math.PI,
    radius: 24,
    collisionRadius: 34,
  },
  {
    id: 'moon-gate-counterweight',
    baseX: 0,
    baseY: 0,
    travelX: 0,
    travelY: 96,
    speed: 0.44,
    phase: Math.PI / 2,
    radius: 20,
    collisionRadius: 30,
  },
];

export const INTERACTION = {
  vertexRadius: 6,
  hitRadius: 12,
  closeSnapRadius: 14,
  minZoom: 0.25,
  maxZoom: 6,
};

export const UNITS = {
  px: { label: 'px', areaLabel: 'px²', pxPerUnit: 1 },
  cm: { label: 'cm', areaLabel: 'cm²', pxPerUnit: 40 },
  m: { label: 'm', areaLabel: 'm²', pxPerUnit: 100 },
};

export const LEVELS = [
  {
    id: 'imperial-garden',
    number: 1,
    name: 'Imperial Garden Training',
    targetAreaCm2: 12,
    timeLimitSeconds: 240,
    obstacleSpeedMultiplier: 0.55,
    counterweightCount: 1,
    description: 'Trace a small garden plot and learn to avoid one slow-moving cracked-stone counterweight.',
  },
  {
    id: 'jade-lotus-court',
    number: 2,
    name: 'Jade Lotus Court',
    targetAreaCm2: 24,
    timeLimitSeconds: 210,
    obstacleSpeedMultiplier: 0.85,
    counterweightCount: 2,
    description: 'Follow the rotating spotlight, avoid two moving counterweights, and stay inside the marked garden boundary.',
  },
  {
    id: 'moon-gate-pavilion',
    number: 3,
    name: 'Imperial Garden Labyrinth',
    targetAreaCm2: 36,
    timeLimitSeconds: 180,
    obstacleSpeedMultiplier: 1.2,
    counterweightCount: 3,
    description: 'Trace a complex garden plot inside the imperial boundary while avoiding three fast-moving cracked-stone counterweights.',
  },
];

export const LOOP = {
  maxDt: 0.05, // seconds, clamps frame spikes
};
