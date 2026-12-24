export const COLORS = {
  background: '#0b1412',
  gridMinor: 'rgba(52, 211, 153, 0.06)',
  gridMajor: 'rgba(52, 211, 153, 0.14)',
  axis: 'rgba(110, 231, 183, 0.25)',
  crosshair: 'rgba(110, 231, 183, 0.28)',

  polyFill: 'rgba(16, 185, 129, 0.18)',
  polyStroke: '#34d399',
  rubberBand: 'rgba(110, 231, 183, 0.65)',

  vertexFill: '#0b1412',
  vertexStroke: '#6ee7b7',
  vertexHover: '#fbbf24',
  vertexFirst: '#a7f3d0',

  centroid: '#fbbf24',
  armPrimary: 'rgba(251, 191, 36, 0.55)',
  armSecondary: 'rgba(110, 231, 183, 0.45)',
  armPivot: '#fbbf24',
};

export const GRID = {
  minorSpacing: 20, // world pixels
  majorEvery: 5,
};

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

export const LOOP = {
  maxDt: 0.05, // seconds, clamps frame spikes
};
