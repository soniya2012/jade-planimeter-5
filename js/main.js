import { COURTYARD, GRID, INTERACTION, UNITS } from './config.js';
import {
  canClosePolygon,
  computeTerritory,
  distance,
  findNearestVertexIndex,
  polygonArea,
  polygonPerimeter,
  snapToGrid,
  validateAreaAgainstTarget,
  worldToGridCell,
  wouldSelfIntersect,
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
const hudHint = document.getElementById('hud-hint');
const DEFAULT_HINT =
  'Click to place vertices • Enter or click first point to close • Drag with middle/right mouse to pan';
const readoutArea = document.getElementById('readout-area');
const readoutAreaUnit = document.getElementById('readout-area-unit');
const readoutPerimeter = document.getElementById('readout-perimeter');
const readoutPerimeterUnit = document.getElementById('readout-perimeter-unit');
const readoutVertices = document.getElementById('readout-vertices');
const readoutCells = document.getElementById('readout-cells');
const readoutStatus = document.getElementById('readout-status');
const readoutCell = document.getElementById('readout-cell');
const targetAreaInput = document.getElementById('target-area-input');
const targetAreaUnit = document.getElementById('target-area-unit');
const targetDelta = document.getElementById('target-delta');
const validationBadge = document.getElementById('validation-badge');
const hudTargetArea = document.getElementById('hud-target-area');
const hudTargetUnit = document.getElementById('hud-target-unit');
const hudCurrentArea = document.getElementById('hud-current-area');
const hudCurrentUnit = document.getElementById('hud-current-unit');
const hudTimer = document.getElementById('hud-timer');
const hudAttempts = document.getElementById('hud-attempts');
const hudDurability = document.querySelector('.hud-durability');
const hudDurabilityValue = document.getElementById('hud-durability-value');
const hudDurabilityFill = document.getElementById('hud-durability-fill');
const hudDurabilityTrack = document.querySelector('.hud-durability-track');

const state = createInitialState();
const pressedKeys = new Set();

function spawnParticles(x, y, count = 10, color = '#6ee7b7', speed = 90) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const spd = speed * (0.35 + Math.random() * 0.9);
    state.particles.push({
      x,
      y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd - 12,
      life: 0.45 + Math.random() * 0.45,
      maxLife: 0.9,
      size: 1.8 + Math.random() * 2.6,
      color,
    });
  }
  if (state.particles.length > 220) {
    state.particles.splice(0, state.particles.length - 220);
  }
}

const engine = new Engine(canvas, {
  onUpdate(dt) {
    state.pulsePhase += dt * 3;
    if (state.timerRunning) {
      const displayedSecond = Math.floor(state.elapsedTime);
      state.elapsedTime += dt;
      if (Math.floor(state.elapsedTime) !== displayedSecond) {
        updateGameHud();
      }
    }

    // Smooth keyboard movement (WASD / Arrow keys)
    let moveX = 0;
    let moveY = 0;
    if (pressedKeys.has('arrowleft') || pressedKeys.has('a')) moveX -= 1;
    if (pressedKeys.has('arrowright') || pressedKeys.has('d') && pressedKeys.has('shift')) moveX += 1;
    if (pressedKeys.has('arrowup') || pressedKeys.has('w')) moveY -= 1;
    if (pressedKeys.has('arrowdown') || pressedKeys.has('s')) moveY += 1;

    if (moveX !== 0 || moveY !== 0) {
      const len = Math.hypot(moveX, moveY);
      const speed = (pressedKeys.has('shift') ? 380 : 210) / state.camera.zoom;
      if (!state.manualGoal) {
        state.manualGoal = { x: state.armTarget.x, y: state.armTarget.y };
      }
      state.manualGoal.x += (moveX / len) * speed * dt;
      state.manualGoal.y += (moveY / len) * speed * dt;
      state.pointerWorld = state.snapGrid
        ? snapToGrid(state.manualGoal, GRID.minorSpacing)
        : { ...state.manualGoal };
      state.hoveredCell = worldToGridCell(state.manualGoal, COURTYARD);
      readoutCell.textContent = state.hoveredCell ? state.hoveredCell.label : '—';
    }

    // Smooth keyboard boundary wheel rotation (Q / R or [ / ])
    let spinInput = 0;
    if (pressedKeys.has('q') || pressedKeys.has('[')) spinInput -= 1;
    if (pressedKeys.has('r') || pressedKeys.has(']')) spinInput += 1;
    if (spinInput !== 0) {
      state.wheelSpinVelocity += spinInput * 10 * dt;
    }

    // Smoothly track keyboard goal, pointer, or last vertex with the planimeter arm
    const goal = state.manualGoal
      ? state.manualGoal
      : state.pointerInside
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

    // Apply damping to manual wheel spin velocity
    state.wheelSpinVelocity *= Math.exp(-4.5 * dt);
    if (Math.abs(state.wheelSpinVelocity) < 0.001) state.wheelSpinVelocity = 0;

    state.wheelAngleTracer += moved * 0.09 + state.wheelSpinVelocity * dt + dt * 0.18;
    state.wheelAnglePole += moved * 0.03 + state.wheelSpinVelocity * 0.55 * dt + dt * 0.1;

    // Emit faint jade sparks when spinning the boundary wheels quickly
    if (Math.abs(state.wheelSpinVelocity) > 1.2 && Math.random() < 0.45) {
      spawnParticles(state.armTarget.x, state.armTarget.y, 1, '#fbbf24', 55);
    }

    // Update active particles
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        state.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-2.8 * dt);
      p.vy *= Math.exp(-2.8 * dt);
    }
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

function setHint(message, isError = false) {
  if (!hudHint) return;
  hudHint.textContent = message;
  hudHint.style.color = isError ? '#f87171' : '';
}

function updatePointerWorld(sx, sy) {
  state.pointerScreen = { x: sx, y: sy };
  const raw = screenToWorld(state, sx, sy, engine.width, engine.height);
  state.pointerWorld = state.snapGrid ? snapToGrid(raw, GRID.minorSpacing) : raw;
  state.hoveredCell = worldToGridCell(raw, COURTYARD);
  state.invalidPreview =
    state.mode === 'draw' &&
    !state.closed &&
    wouldSelfIntersect(state.vertices, state.pointerWorld);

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

  // Target area validation (shoelace area vs target, ±5% tolerance)
  const targetVal = parseFloat(targetAreaInput.value);
  targetAreaUnit.textContent = u.areaLabel;
  const result = validateAreaAgainstTarget(areaVal, targetVal, 0.05);
  if (result.status === 'match') {
    state.timerRunning = false;
  }

  validationBadge.className = 'validation-badge';
  if (result.status === 'match') {
    validationBadge.textContent = 'Match';
    validationBadge.classList.add('match');
    const sign = result.delta >= 0 ? '+' : '';
    targetDelta.textContent = `Δ ${sign}${result.delta.toFixed(2)} ${u.areaLabel} (${(result.pctError * 100).toFixed(1)}%)`;
    if (!state.lastMatched && state.vertices.length >= 3) {
      state.lastMatched = true;
      for (const v of state.vertices) {
        spawnParticles(v.x, v.y, 8, '#fbbf24', 110);
      }
    }
  } else if (result.status === 'under' || result.status === 'over') {
    state.lastMatched = false;
    validationBadge.textContent = result.status === 'under' ? 'Under' : 'Over';
    validationBadge.classList.add(result.status);
    const sign = result.delta >= 0 ? '+' : '';
    targetDelta.textContent = `Δ ${sign}${result.delta.toFixed(2)} ${u.areaLabel} (${(result.pctError * 100).toFixed(1)}%)`;
  } else {
    state.lastMatched = false;
    validationBadge.textContent = 'Waiting';
    targetDelta.textContent = '±5% tolerance';
  }
  updateGameHud();
}

function updateGameHud() {
  const u = UNITS[state.unit];
  const targetVal = Number.parseFloat(targetAreaInput.value);
  const currentArea = polygonArea(state.vertices) / (u.pxPerUnit * u.pxPerUnit);
  const totalSeconds = Math.floor(state.elapsedTime);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  hudTargetArea.textContent = Number.isFinite(targetVal) ? targetVal.toFixed(2) : '—';
  hudTargetUnit.textContent = u.areaLabel;
  hudCurrentArea.textContent = currentArea.toFixed(2);
  hudCurrentUnit.textContent = u.areaLabel;
  hudTimer.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  hudAttempts.textContent = String(state.attempts);
  hudDurabilityValue.textContent = `${state.durability}%`;
  hudDurabilityFill.style.width = `${state.durability}%`;
  hudDurabilityTrack.setAttribute('aria-valuenow', String(state.durability));
  hudDurability.classList.toggle('warning', state.durability <= 30 && state.durability > 0);
  hudDurability.classList.toggle('depleted', state.durability === 0);
}

function setMode(mode) {
  state.mode = mode;
  btnDraw.classList.toggle('active', mode === 'draw');
  btnEdit.classList.toggle('active', mode === 'edit');
  canvas.style.cursor = mode === 'draw' ? 'crosshair' : 'grab';
}

function closePolygon() {
  if (state.closed) return;

  const check = canClosePolygon(state.vertices);
  if (!check.ok) {
    state.durability = Math.max(0, state.durability - 10);
    updateGameHud();
    setHint(check.reason, true);
    return;
  }
  state.closed = true;
  state.attempts += 1;
  state.invalidPreview = false;
  for (const v of state.vertices) {
    spawnParticles(v.x, v.y, 7, '#6ee7b7', 95);
  }
  setHint('Boundary closed • Switch to Edit (E) to adjust vertices', false);
  updateReadouts();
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
  state.elapsedTime = 0;
  state.timerStarted = false;
  state.timerRunning = false;
  state.attempts = 0;
  state.durability = 100;
  state.lastMatched = false;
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

  // Prevent duplicate adjacent vertex
  if (
    state.vertices.length > 0 &&
    distance(state.pointerWorld, state.vertices[state.vertices.length - 1]) < 4
  ) {
    setHint('Point is too close to the previous vertex', true);
    return;
  }

  // Prevent self-intersecting boundary path
  if (wouldSelfIntersect(state.vertices, state.pointerWorld)) {
    setHint('Invalid path: edges cannot cross each other', true);
    return;
  }

  state.vertices.push({ x: state.pointerWorld.x, y: state.pointerWorld.y });
  if (!state.timerStarted) {
    state.timerStarted = true;
    state.timerRunning = true;
  }
  spawnParticles(state.pointerWorld.x, state.pointerWorld.y, 8, '#6ee7b7', 80);
  setHint(DEFAULT_HINT, false);
  updateReadouts();
});

canvas.addEventListener('pointermove', (e) => {
  state.manualGoal = null;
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
    if (e.shiftKey) {
      // Shift + Scroll smoothly spins the boundary wheels
      state.wheelSpinVelocity += Math.sign(e.deltaY) * 2.4;
      return;
    }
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

targetAreaInput.addEventListener('input', () => {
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

// Keyboard Shortcuts & Continuous Controls
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;

  const key = e.key.toLowerCase();
  pressedKeys.add(key);

  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
    e.preventDefault();
  }

  if (key === 'd' && !e.shiftKey) setMode('draw');
  else if (key === 'e') setMode('edit');
  else if (key === 'enter' || key === 'c') closePolygon();
  else if (key === 'escape') clearAll();
  else if (key === '0') resetView();
  else if ((e.ctrlKey || e.metaKey) && key === 'z') {
    e.preventDefault();
    undoVertex();
  }
});

window.addEventListener('keyup', (e) => {
  pressedKeys.delete(e.key.toLowerCase());
});

window.addEventListener('blur', () => {
  pressedKeys.clear();
});

// Initialize
setMode('draw');
updateReadouts();
engine.start();
