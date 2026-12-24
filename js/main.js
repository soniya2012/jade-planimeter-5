import { COURTYARD, GRID, INTERACTION, UNITS } from './config.js';
import {
  computeTerritory,
  distance,
  findNearestVertexIndex,
  polygonArea,
  polygonPerimeter,
  snapToGrid,
  worldToGridCell,
} from './geometry.js';
import { createInitialState, screenToWorld } from './state.js';
import { Engine } from './engine.js';
import { renderScene } from './renderer.js';

const canvas = document.getElementById('planimeter-canvas');
const btnDraw = document.getElementById('btn-mode-draw');
const btnEdit = document.getElementById('btn-mode-edit');
const btnClose = document.getElementById('btn-close');
const btnUndo = document.getElementById('btn-undo');
const btnClear = document.getElementById('btn-clear');
const btnResetView = document.getElementById('btn-reset-view');
const unitSelect = document.getElementById('unit-select');
const toggleGrid = document.getElementById('toggle-grid');
const toggleTerritory = document.getElementById('toggle-territory');
const toggleSnap = document.getElementById('toggle-snap');
const toggleArm = document.getElementById('toggle-arm');

const hudCoords = document.getElementById('hud-coords');
const readoutArea = document.getElementById('readout-area');
const readoutAreaUnit = document.getElementById('readout-area-unit');
const readoutPerimeter = document.getElementById('readout-perimeter');
const readoutPerimeterUnit = document.getElementById('readout-perimeter-unit');
const readoutVertices = document.getElementById('readout-vertices');
const readoutCells = document.getElementById('readout-cells');
const readoutStatus = document.getElementById('readout-status');
const readoutCell = document.getElementById('readout-cell');

const state = createInitialState();

const engine = new Engine(canvas, {
  onUpdate(dt) {
    state.pulsePhase += dt * 3;
    // Smoothly track pointer or last vertex with the planimeter arm
    const goal = state.pointerInside
      ? state.pointerWorld
      : state.vertices.length > 0
      ? state.vertices[state.vertices.length - 1]
      : { x: 0, y: 0 };

    const lerp = 1 - Math.exp(-14 * dt);
    const prevX = state.armTarget.x;
    const prevY = state.armTarget.y;
    state.armTarget.x += (goal.x - state.armTarget.x) * lerp;
    state.armTarget.y += (goal.y - state.armTarget.y) * lerp;

    const dx = state.armTarget.x - prevX;
    const dy = state.armTarget.y - prevY;
    const moved = Math.hypot(dx, dy);
    state.wheelAngleTracer += (moved * 0.09) + dt * 0.45;
    state.wheelAnglePole += (moved * 0.03) + dt * 0.25;
  },
  onRender(ctx, width, height) {
    renderScene(ctx, width, height, state);
  },
});

function getPointerCoords(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  };
}

function updatePointerWorld(sx, sy) {
  state.pointerScreen = { x: sx, y: sy };
  const raw = screenToWorld(state, sx, sy, engine.width, engine.height);
  state.pointerWorld = state.snapGrid ? snapToGrid(raw, GRID.minorSpacing) : raw;
  state.hoveredCell = worldToGridCell(raw, COURTYARD);

  const u = UNITS[state.unit];
  const ux = state.pointerWorld.x / u.pxPerUnit;
  const uy = -state.pointerWorld.y / u.pxPerUnit;
  const cellText = state.hoveredCell ? `  [${state.hoveredCell.label}]` : '';
  hudCoords.textContent = `x: ${ux.toFixed(2)}  y: ${uy.toFixed(2)} ${u.label}${cellText}`;
  readoutCell.textContent = state.hoveredCell ? state.hoveredCell.label : '—';
}

function updateReadouts() {
  const u = UNITS[state.unit];
  const areaPx = state.closed ? polygonArea(state.vertices) : 0;
  const perimPx = polygonPerimeter(state.vertices, state.closed);

  state.territory = state.closed
    ? computeTerritory(state.vertices, COURTYARD)
    : { cells: [], edges: [] };

  const areaVal = areaPx / (u.pxPerUnit * u.pxPerUnit);
  const perimVal = perimPx / u.pxPerUnit;

  readoutArea.textContent = areaVal.toFixed(2);
  readoutAreaUnit.textContent = u.areaLabel;
  readoutPerimeter.textContent = perimVal.toFixed(2);
  readoutPerimeterUnit.textContent = u.label;
  readoutVertices.textContent = String(state.vertices.length);
  readoutCells.textContent = String(state.territory.cells.length);
  readoutStatus.textContent = state.closed ? 'Closed' : 'Open';
}

function setMode(mode) {
  state.mode = mode;
  btnDraw.classList.toggle('active', mode === 'draw');
  btnEdit.classList.toggle('active', mode === 'edit');
  canvas.style.cursor = mode === 'draw' ? 'crosshair' : 'grab';
}

function closePolygon() {
  if (state.vertices.length >= 3) {
    state.closed = true;
    updateReadouts();
  }
}

function undoVertex() {
  if (state.closed) {
    state.closed = false;
  } else {
    state.vertices.pop();
  }
  updateReadouts();
}

function clearAll() {
  state.vertices = [];
  state.closed = false;
  state.hoveredVertex = -1;
  state.dragVertex = -1;
  updateReadouts();
}

function resetView() {
  state.camera.x = 0;
  state.camera.y = 0;
  state.camera.zoom = 1;
}

// Canvas Pointer Events
canvas.addEventListener('pointerenter', () => {
  state.pointerInside = true;
});

canvas.addEventListener('pointerleave', () => {
  state.pointerInside = false;
  state.isPanning = false;
  state.dragVertex = -1;
});

canvas.addEventListener('pointerdown', (e) => {
  const { x, y } = getPointerCoords(e);
  updatePointerWorld(x, y);

  // Middle or right mouse button pans the view
  if (e.button === 1 || e.button === 2) {
    state.isPanning = true;
    state.panStartScreen = { x, y };
    state.panStartCamera = { x: state.camera.x, y: state.camera.y };
    canvas.setPointerCapture(e.pointerId);
    return;
  }

  if (e.button !== 0) return;

  if (state.mode === 'edit') {
    const idx = findNearestVertexIndex(
      state.vertices,
      state.pointerWorld,
      INTERACTION.hitRadius / state.camera.zoom
    );
    if (idx !== -1) {
      state.dragVertex = idx;
      canvas.setPointerCapture(e.pointerId);
    }
    return;
  }

  // Draw mode
  if (state.closed) {
    return;
  }

  if (
    state.vertices.length >= 3 &&
    distance(state.pointerWorld, state.vertices[0]) <=
      INTERACTION.closeSnapRadius / state.camera.zoom
  ) {
    closePolygon();
    return;
  }

  state.vertices.push({ x: state.pointerWorld.x, y: state.pointerWorld.y });
  updateReadouts();
});

canvas.addEventListener('pointermove', (e) => {
  const { x, y } = getPointerCoords(e);

  if (state.isPanning) {
    const dx = (x - state.panStartScreen.x) / state.camera.zoom;
    const dy = (y - state.panStartScreen.y) / state.camera.zoom;
    state.camera.x = state.panStartCamera.x - dx;
    state.camera.y = state.panStartCamera.y - dy;
    updatePointerWorld(x, y);
    return;
  }

  updatePointerWorld(x, y);

  if (state.dragVertex !== -1) {
    state.vertices[state.dragVertex] = {
      x: state.pointerWorld.x,
      y: state.pointerWorld.y,
    };
    updateReadouts();
    return;
  }

  state.hoveredVertex = findNearestVertexIndex(
    state.vertices,
    state.pointerWorld,
    INTERACTION.hitRadius / state.camera.zoom
  );
});

canvas.addEventListener('pointerup', (e) => {
  if (state.isPanning || state.dragVertex !== -1) {
    state.isPanning = false;
    state.dragVertex = -1;
    if (canvas.hasPointerCapture(e.pointerId)) {
      canvas.releasePointerCapture(e.pointerId);
    }
  }
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    state.camera.zoom = Math.min(
      INTERACTION.maxZoom,
      Math.max(INTERACTION.minZoom, state.camera.zoom * factor)
    );
    const { x, y } = getPointerCoords(e);
    updatePointerWorld(x, y);
  },
  { passive: false }
);

// UI Controls
btnDraw.addEventListener('click', () => setMode('draw'));
btnEdit.addEventListener('click', () => setMode('edit'));
btnClose.addEventListener('click', closePolygon);
btnUndo.addEventListener('click', undoVertex);
btnClear.addEventListener('click', clearAll);
btnResetView.addEventListener('click', resetView);

unitSelect.addEventListener('change', (e) => {
  state.unit = e.target.value;
  updateReadouts();
});

toggleGrid.addEventListener('change', (e) => {
  state.showGrid = e.target.checked;
});

toggleTerritory.addEventListener('change', (e) => {
  state.showTerritory = e.target.checked;
});

toggleSnap.addEventListener('change', (e) => {
  state.snapGrid = e.target.checked;
});

toggleArm.addEventListener('change', (e) => {
  state.showArm = e.target.checked;
});

// Keyboard Shortcuts
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;

  const key = e.key.toLowerCase();
  if (key === 'd') setMode('draw');
  else if (key === 'e') setMode('edit');
  else if (key === 'enter' || key === 'c') closePolygon();
  else if (key === 'escape') clearAll();
  else if (key === '0') resetView();
  else if ((e.ctrlKey || e.metaKey) && key === 'z') {
    e.preventDefault();
    undoVertex();
  }
});

// Initialize
setMode('draw');
updateReadouts();
engine.start();
