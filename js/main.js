import {
  COURTYARD,
  COUNTERWEIGHTS,
  GRID,
  INTERACTION,
  LEVELS,
  LEVEL_2_GARDEN_BOUNDS,
  LEVEL_3_GARDEN_BOUNDS,
  SPOTLIGHT,
  UNITS,
} from './config.js';
import {
  canClosePolygon,
  computeTerritory,
  distance,
  findNearestVertexIndex,
  polygonArea,
  polygonPerimeter,
  segmentIntersectsCircle,
  segmentsWithinDistance,
  snapToGrid,
  validateAreaAgainstTarget,
  worldToGridCell,
  wouldSelfIntersectAfterVertexMove,
  wouldSelfIntersect,
} from './geometry.js';
import { createInitialState, screenToWorld } from './state.js';
import { Engine } from './engine.js';
import { renderScene } from './renderer.js';
import { SoundManager } from './audio.js';

const canvas = document.getElementById('planimeter-canvas');
const btnDraw = document.getElementById('btn-mode-draw');
const btnEdit = document.getElementById('btn-mode-edit');
const btnClose = document.getElementById('btn-close');
const btnUndo = document.getElementById('btn-undo');
const btnClear = document.getElementById('btn-clear');
const btnResetView = document.getElementById('btn-reset-view');
const btnLevels = document.getElementById('btn-levels');
const btnPause = document.getElementById('btn-pause');
const btnRestart = document.getElementById('btn-restart');
const btnMainMenu = document.getElementById('btn-main-menu');
const unitSelect = document.getElementById('unit-select');
const toggleGrid = document.getElementById('toggle-grid');
const toggleTerritory = document.getElementById('toggle-territory');
const toggleSnap = document.getElementById('toggle-snap');
const toggleArm = document.getElementById('toggle-arm');
const toggleAudio = document.getElementById('toggle-audio');

const hudCoords = document.getElementById('hud-coords');
const hudHint = document.getElementById('hud-hint');
const hudTargetArea = document.getElementById('hud-target-area');
const hudTargetUnit = document.getElementById('hud-target-unit');
const hudCurrentArea = document.getElementById('hud-current-area');
const hudCurrentUnit = document.getElementById('hud-current-unit');
const hudTimer = document.getElementById('hud-timer');
const hudAttempts = document.getElementById('hud-attempts');
const hudDurability = document.getElementById('hud-durability');
const hudDurabilityTrack = document.querySelector('.durability-track');
const hudDurabilityFill = document.getElementById('hud-durability-fill');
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
const mainMenuDialog = document.getElementById('main-menu-dialog');
const instructionsDialog = document.getElementById('instructions-dialog');
const pauseDialog = document.getElementById('pause-dialog');
const levelTitle = document.getElementById('level-title');
const levelNumber = document.querySelector('.level-number');
const levelType = document.querySelector('.level-type');
const levelObstacleStatus = document.querySelector('.level-obstacles strong');
const levelDescription = document.querySelector('.level-card > p');
const levelSelectDialog = document.getElementById('level-select-dialog');
const levelList = document.getElementById('level-list');
const completionDialog = document.getElementById('level-complete-dialog');
const completionKicker = completionDialog.querySelector('.dialog-kicker');
const completionSeal = document.getElementById('completion-seal');
const completionTitle = document.getElementById('completion-title');
const completionMessage = document.getElementById('completion-message');
const completionTime = document.getElementById('completion-time');
const completionAttempts = document.getElementById('completion-attempts');
const btnNextLevel = document.getElementById('btn-next-level');
const btnMenuResume = document.getElementById('btn-menu-resume');

const PROGRESS_STORAGE_KEY = 'jade-planimeter-level-progress';

function loadCompletedLevels() {
  try {
    const savedProgress = localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!savedProgress) return new Set();

    const parsedProgress = JSON.parse(savedProgress);
    if (!parsedProgress || !Array.isArray(parsedProgress.completed)) {
      throw new Error('Saved level progress has an invalid format');
    }

    return new Set(
      LEVELS
        .map((level) => level.id)
        .filter((levelId) => parsedProgress.completed.includes(levelId))
    );
  } catch (error) {
    console.error('Unable to load saved level progress:', error);
    return new Set();
  }
}

const state = createInitialState();
const completedLevels = loadCompletedLevels();
const pressedKeys = new Set();
const soundManager = new SoundManager();
let gamePaused = true;
let hasStarted = false;
let levelSelectionReturn = 'resume';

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
    if (gamePaused) return;
    state.pulsePhase += dt * 3;
    if (state.currentLevelIndex === 1) {
      state.spotlightAngle =
        (state.spotlightAngle +
          dt * SPOTLIGHT.rotationSpeed * currentLevel().obstacleSpeedMultiplier) %
        (Math.PI * 2);
    }
    if (state.counterweights.length > 0 || state.currentLevelIndex === 1) {
      state.obstacleTime += dt;
      if (state.counterweights.length > 0) advanceCounterweights(dt);
    }
    if (gamePaused) return;
    if (state.challengeStarted && !state.challengeCompleted && !state.challengeFailed) {
      state.elapsedSeconds = Math.min(
        currentLevel().timeLimitSeconds,
        state.elapsedSeconds + dt
      );
      updateTimerHud();
      if (state.elapsedSeconds >= currentLevel().timeLimitSeconds) {
        failCurrentLevel();
        return;
      }
    }

    // Smooth keyboard movement (WASD / Arrow keys)
    let moveX = 0;
    let moveY = 0;
    if (pressedKeys.has('arrowleft') || pressedKeys.has('a')) moveX -= 1;
    if (pressedKeys.has('arrowright') || pressedKeys.has('d')) moveX += 1;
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
      state.manualGoal = clampToRestrictedGarden(state.manualGoal);
      state.manualGoal = resolveCounterweightCollision(state.manualGoal, state.challengeStarted);
      state.pointerWorld = state.snapGrid
        ? snapToGrid(state.manualGoal, GRID.minorSpacing)
        : { ...state.manualGoal };
      state.hoveredCell = worldToGridCell(state.manualGoal, COURTYARD);
      readoutCell.textContent = state.hoveredCell ? state.hoveredCell.label : '—';
    }
    if (gamePaused) return;

    // Smooth keyboard boundary wheel rotation (Q / R or [ / ])
    let spinInput = 0;
    if (pressedKeys.has('q') || pressedKeys.has('[')) spinInput -= 1;
    if (pressedKeys.has('r') || pressedKeys.has(']')) spinInput += 1;
    if (spinInput !== 0) {
      state.wheelSpinVelocity += spinInput * 10 * dt;
    }

    // Smoothly track keyboard goal, pointer, or last vertex with the planimeter arm
    const rawGoal = state.manualGoal
      ? state.manualGoal
      : state.pointerInside
      ? state.pointerWorld
      : state.vertices.length > 0
      ? state.vertices[state.vertices.length - 1]
      : { x: 0, y: 0 };
    const goal = resolveCounterweightCollision(
      clampToRestrictedGarden(rawGoal),
      state.challengeStarted
    );

    const lerp = 1 - Math.exp(-14 * dt);
    const prevX = state.armTarget.x;
    const prevY = state.armTarget.y;
    state.armTarget.x += (goal.x - state.armTarget.x) * lerp;
    state.armTarget.y += (goal.y - state.armTarget.y) * lerp;
    if (gamePaused) return;

    const dx = state.armTarget.x - prevX;
    const dy = state.armTarget.y - prevY;
    const moved = Math.hypot(dx, dy);

    // Apply damping to manual wheel spin velocity
    state.wheelSpinVelocity *= Math.exp(-4.5 * dt);
    if (Math.abs(state.wheelSpinVelocity) < 0.001) state.wheelSpinVelocity = 0;

    state.wheelAngleTracer += moved * 0.09 + state.wheelSpinVelocity * dt + dt * 0.18;
    state.wheelAnglePole += moved * 0.03 + state.wheelSpinVelocity * 0.55 * dt + dt * 0.1;
    soundManager.playMechanism(moved, state.wheelSpinVelocity);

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

function currentLevel() {
  return LEVELS[state.currentLevelIndex];
}

function isWithinRestrictedGarden(point) {
  const bounds = state.currentLevelIndex === 2
    ? LEVEL_3_GARDEN_BOUNDS
    : LEVEL_2_GARDEN_BOUNDS;
  const { minX, minY, maxX, maxY } = bounds;
  return point.x >= minX && point.x <= maxX && point.y >= minY && point.y <= maxY;
}

function clampToRestrictedGarden(point) {
  if (state.currentLevelIndex !== 1 && state.currentLevelIndex !== 2) return point;
  const bounds = state.currentLevelIndex === 2
    ? LEVEL_3_GARDEN_BOUNDS
    : LEVEL_2_GARDEN_BOUNDS;
  const { minX, minY, maxX, maxY } = bounds;
  return {
    x: Math.min(maxX, Math.max(minX, point.x)),
    y: Math.min(maxY, Math.max(minY, point.y)),
  };
}

function advanceCounterweights(dt) {
  for (const counterweight of state.counterweights) {
    const previousPosition = { x: counterweight.x, y: counterweight.y };
    const phase = state.obstacleTime * counterweight.speed + counterweight.phase;
    counterweight.x = counterweight.baseX + Math.sin(phase) * counterweight.travelX;
    counterweight.y =
      counterweight.baseY + Math.sin(phase * 0.7 + counterweight.phase) * counterweight.travelY;
    counterweight.impact = Math.max(0, counterweight.impact - dt * 2.2);

    if (findMovingCounterweightBoundaryCollision(previousPosition, counterweight)) {
      recordCounterweightImpact(counterweight);
    }
  }
}

function findMovingCounterweightBoundaryCollision(start, counterweight) {
  const vertices = state.vertices;
  const radius = counterweight.collisionRadius;

  if (vertices.length === 1) {
    return segmentIntersectsCircle(start, counterweight, vertices[0], radius);
  }

  for (let i = 0; i < vertices.length - 1; i++) {
    if (segmentsWithinDistance(start, counterweight, vertices[i], vertices[i + 1], radius)) {
      return true;
    }
  }

  return state.closed &&
    vertices.length > 2 &&
    segmentsWithinDistance(start, counterweight, vertices[vertices.length - 1], vertices[0], radius);
}

function findCounterweightCollision(point, start = null) {
  if (state.counterweights.length === 0) return null;
  return state.counterweights.find((counterweight) =>
    start
      ? segmentIntersectsCircle(start, point, counterweight, counterweight.collisionRadius)
      : distance(point, counterweight) <= counterweight.collisionRadius
  ) || null;
}

function findVertexCounterweightCollision(index, candidate) {
  const hit = findCounterweightCollision(candidate);
  if (hit) return hit;

  const vertexCount = state.vertices.length;
  const previousIndex = index > 0 ? index - 1 : state.closed ? vertexCount - 1 : -1;
  const nextIndex = index < vertexCount - 1 ? index + 1 : state.closed ? 0 : -1;
  if (previousIndex !== -1) {
    const previousHit = findCounterweightCollision(candidate, state.vertices[previousIndex]);
    if (previousHit) return previousHit;
  }
  if (nextIndex !== -1) {
    return findCounterweightCollision(candidate, state.vertices[nextIndex]);
  }
  return null;
}

function findPolygonCounterweightCollision(vertices) {
  for (let i = 0; i < vertices.length; i++) {
    const next = vertices[(i + 1) % vertices.length];
    const hit = findCounterweightCollision(next, vertices[i]);
    if (hit) return hit;
  }
  return null;
}

function updateDurabilityHud() {
  hudDurability.textContent = `${state.durability}%`;
  hudDurabilityTrack.setAttribute('aria-valuenow', String(state.durability));
  hudDurabilityFill.style.width = `${state.durability}%`;
  hudDurabilityFill.style.backgroundColor =
    state.durability <= 30 ? 'var(--danger)' : 'var(--jade-400)';
}

function recordCounterweightImpact(counterweight) {
  if (state.challengeFailed || state.challengeCompleted) return;
  state.challengeStarted = true;
  if (state.obstacleTime - counterweight.lastImpactSeconds >= 0.65) {
    counterweight.impact = 1;
    counterweight.crackLevel = Math.min(1, counterweight.crackLevel + 0.18);
    state.durability = Math.max(0, state.durability - 5);
    counterweight.lastImpactSeconds = state.obstacleTime;
    updateDurabilityHud();
    soundManager.playStoneCrack();
    if (state.durability === 0) {
      failCurrentLevel('durability');
      return;
    }
  }
  setHint('Counterweight collision: keep the tracer and boundary outside the cracked stone', true);
}

function resolveCounterweightCollision(point, reportImpact) {
  if (state.counterweights.length === 0) return point;
  let resolved = { ...point };

  for (let pass = 0; pass < 2; pass++) {
    for (const counterweight of state.counterweights) {
      const dx = resolved.x - counterweight.x;
      const dy = resolved.y - counterweight.y;
      const minimumDistance = counterweight.collisionRadius + 8;
      const distanceToCenter = Math.hypot(dx, dy);
      if (distanceToCenter >= minimumDistance) continue;

      if (reportImpact) recordCounterweightImpact(counterweight);
      const directionX = distanceToCenter > 0.001 ? dx / distanceToCenter : 1;
      const directionY = distanceToCenter > 0.001 ? dy / distanceToCenter : 0;
      resolved = {
        x: counterweight.x + directionX * minimumDistance,
        y: counterweight.y + directionY * minimumDistance,
      };
    }
  }

  return resolved;
}

function isLevelUnlocked(index) {
  return Number.isInteger(index) &&
    index >= 0 &&
    index < LEVELS.length &&
    (index === 0 || completedLevels.has(LEVELS[index - 1].id));
}

function updateLevelProgressButton() {
  btnLevels.textContent = `Levels ${completedLevels.size}/${LEVELS.length}`;
}

function renderLevelSelection() {
  levelList.replaceChildren();

  LEVELS.forEach((level, index) => {
    const isUnlocked = isLevelUnlocked(index);
    const isComplete = completedLevels.has(level.id);
    const isCurrent = index === state.currentLevelIndex;
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'level-option';
    option.disabled = !isUnlocked;
    option.setAttribute(
      'aria-label',
      `Level ${level.number}: ${level.name}, ${isComplete ? 'complete' : isUnlocked ? 'unlocked' : 'locked'}`
    );
    if (isCurrent) option.setAttribute('aria-current', 'step');

    const number = document.createElement('span');
    number.className = 'level-option-number';
    number.textContent = String(level.number);

    const copy = document.createElement('span');
    copy.className = 'level-option-copy';
    const name = document.createElement('strong');
    name.textContent = level.name;
    const description = document.createElement('small');
    description.textContent =
      `${level.description} Target: ${level.targetAreaCm2} cm² · Time: ${formatDuration(level.timeLimitSeconds)}.`;
    copy.append(name, description);

    const status = document.createElement('span');
    status.className = 'level-option-status';
    status.textContent = isComplete ? 'Complete' : isUnlocked ? (isCurrent ? 'Current' : 'Unlocked') : 'Locked';
    if (isComplete) status.classList.add('is-complete');
    else if (isUnlocked) status.classList.add('is-unlocked');

    option.append(number, copy, status);
    option.addEventListener('click', () => startLevel(index));
    levelList.append(option);
  });
}

function openLevelSelection(returnTo = 'resume') {
  levelSelectionReturn = returnTo;
  setGamePaused(true);
  if (mainMenuDialog.open) mainMenuDialog.close();
  if (pauseDialog.open) pauseDialog.close();
  if (instructionsDialog.open) instructionsDialog.close();
  if (completionDialog.open) completionDialog.close();
  renderLevelSelection();
  if (!levelSelectDialog.open) levelSelectDialog.showModal();
}

function setGamePaused(paused) {
  gamePaused = paused;
  soundManager.setPaused(paused);
  if (paused) {
    pressedKeys.clear();
    state.dragVertex = -1;
    state.dragVertexLastWorld = null;
    state.isPanning = false;
  }
}

function openMainMenu() {
  [instructionsDialog, pauseDialog, levelSelectDialog, completionDialog].forEach((dialog) => {
    if (dialog.open) dialog.close();
  });
  setGamePaused(true);
  btnMenuResume.hidden = !hasStarted || state.challengeCompleted || state.challengeFailed;
  if (!mainMenuDialog.open) mainMenuDialog.showModal();
}

function openPauseMenu() {
  if (!hasStarted || gamePaused || state.challengeCompleted || state.challengeFailed) return;
  setGamePaused(true);
  if (!pauseDialog.open) pauseDialog.showModal();
}

function resumeGame() {
  if (state.challengeCompleted || state.challengeFailed) {
    openMainMenu();
    return;
  }
  [mainMenuDialog, instructionsDialog, pauseDialog, levelSelectDialog].forEach((dialog) => {
    if (dialog.open) dialog.close();
  });
  setGamePaused(false);
}

function closeLevelSelection() {
  if (levelSelectDialog.open) levelSelectDialog.close();
  if (levelSelectionReturn === 'pause' && !state.challengeCompleted && !state.challengeFailed) {
    setGamePaused(true);
    if (!pauseDialog.open) pauseDialog.showModal();
  } else if (levelSelectionReturn === 'main' || !hasStarted) {
    openMainMenu();
  } else {
    resumeGame();
  }
}

function openInstructions() {
  if (mainMenuDialog.open) mainMenuDialog.close();
  if (!instructionsDialog.open) instructionsDialog.showModal();
}

function setTargetForCurrentUnit() {
  const targetAreaPx = currentLevel().targetAreaCm2 * UNITS.cm.pxPerUnit ** 2;
  const targetAreaInUnit = targetAreaPx / UNITS[state.unit].pxPerUnit ** 2;
  targetAreaInput.value = targetAreaInUnit.toFixed(2);
}

function startLevel(index, resumeAfterStart = true) {
  if (!isLevelUnlocked(index)) return;
  [mainMenuDialog, instructionsDialog, pauseDialog, levelSelectDialog, completionDialog]
    .forEach((dialog) => {
      if (dialog.open) dialog.close();
    });

  state.currentLevelIndex = index;
  hasStarted = resumeAfterStart;
  setGamePaused(!resumeAfterStart);
  const level = currentLevel();
  state.vertices = [];
  state.closed = false;
  state.hoveredVertex = -1;
  state.hoveredCell = null;
  state.dragVertex = -1;
  state.dragVertexLastWorld = null;
  state.isPanning = false;
  state.pointerInside = false;
  state.pointerScreen = { x: 0, y: 0 };
  state.pointerWorld = { x: 0, y: 0 };
  state.invalidPreview = false;
  state.territory = { cells: [], edges: [] };
  state.particles = [];
  state.elapsedSeconds = 0;
  state.challengeStarted = false;
  state.challengeCompleted = false;
  state.challengeFailed = false;
  state.lastMatched = false;
  state.attempts = 0;
  state.durability = 100;
  state.manualGoal = null;
  state.wheelSpinVelocity = 0;
  state.wheelAnglePole = 0;
  state.wheelAngleTracer = 0;
  state.spotlightAngle = 0;
  state.obstacleTime = 0;
  state.counterweights = COUNTERWEIGHTS.slice(0, level.counterweightCount)
    .map((counterweight) => ({
      ...counterweight,
      speed: counterweight.speed * level.obstacleSpeedMultiplier,
      x: counterweight.baseX,
      y: counterweight.baseY,
      impact: 0,
      crackLevel: 0.35,
      lastImpactSeconds: -Infinity,
    }));
  state.armTarget = { x: 0, y: 0 };
  resetView();
  setMode('draw');

  document.querySelector('.subtitle').textContent =
    `Level ${level.number}: ${level.name}`;
  levelNumber.textContent = `LEVEL ${level.number}`;
  levelTitle.textContent = level.name;
  levelType.textContent = ['Training', 'Dual hazards', 'Advanced'][index];
  levelObstacleStatus.textContent = index === 1
    ? `${state.counterweights.length} moving + spotlight`
    : `${state.counterweights.length} moving`;
  levelDescription.textContent =
    `${level.description} Target area: ${level.targetAreaCm2} cm². Time limit: ${formatDuration(level.timeLimitSeconds)}.`;
  targetAreaInput.disabled = true;
  targetAreaInput.title = 'Each level has a fixed target area.';
  setTargetForCurrentUnit();
  setHint(DEFAULT_HINT);
  updateTimerHud();
  updateReadouts();
  updateLevelProgressButton();
}

function completeCurrentLevel() {
  if (state.challengeFailed) return;
  const level = currentLevel();
  const isNewCompletion = !completedLevels.has(level.id);
  completedLevels.add(level.id);

  if (isNewCompletion) {
    try {
      localStorage.setItem(
        PROGRESS_STORAGE_KEY,
        JSON.stringify({ completed: [...completedLevels] })
      );
    } catch (error) {
      console.error('Unable to save level progress:', error);
    }
  }

  updateLevelProgressButton();
  renderLevelSelection();
  soundManager.playVictory();
  completionSeal.textContent = '✓';
  completionSeal.classList.remove('failed');
  completionTitle.textContent = `${level.name} complete`;
  completionKicker.textContent = 'LEVEL COMPLETE';
  completionTime.textContent = formatDuration(state.elapsedSeconds);
  completionAttempts.textContent = String(state.attempts);
  document.querySelector('.completion-stats span').textContent = 'Time';

  const nextIndex = state.currentLevelIndex + 1;
  if (nextIndex < LEVELS.length) {
    completionMessage.textContent =
      `Excellent survey. Level ${LEVELS[nextIndex].number}, ${LEVELS[nextIndex].name}, is now unlocked.`;
    btnNextLevel.textContent = `Next: ${LEVELS[nextIndex].name}`;
    btnNextLevel.hidden = false;
  } else {
    completionMessage.textContent =
      'All three garden surveys are complete. Your planimeter journey is finished.';
    btnNextLevel.hidden = true;
  }

  if (!completionDialog.open) completionDialog.showModal();
  setGamePaused(true);
}

function failCurrentLevel(reason = 'time') {
  if (state.challengeFailed || state.challengeCompleted) return;
  state.challengeFailed = true;
  completionSeal.textContent = '!';
  completionSeal.classList.add('failed');
  const failureMessage = reason === 'durability'
    ? 'The planimeter was damaged beyond repair.'
    : 'The time limit expired before the survey was complete.';
  completionKicker.textContent = 'SURVEY FAILED';
  completionTitle.textContent = reason === 'durability' ? 'Planimeter broken' : 'Time expired';
  completionMessage.textContent = `${currentLevel().name}: ${failureMessage} Replay the level to try again.`;
  completionTime.textContent = formatDuration(state.elapsedSeconds);
  completionAttempts.textContent = String(state.attempts);
  document.querySelector('.completion-stats span').textContent = 'Time';
  btnNextLevel.hidden = true;
  document.getElementById('btn-replay-level').textContent = 'Replay Level';
  if (!completionDialog.open) completionDialog.showModal();
  setGamePaused(true);
}

function updatePointerWorld(sx, sy) {
  state.pointerScreen = { x: sx, y: sy };
  const raw = screenToWorld(state, sx, sy, engine.width, engine.height);
  state.pointerWorld = state.snapGrid ? snapToGrid(raw, GRID.minorSpacing) : raw;
  state.hoveredCell = worldToGridCell(raw, COURTYARD);
  const outsideGarden =
    (state.currentLevelIndex === 1 || state.currentLevelIndex === 2) &&
    !isWithinRestrictedGarden(state.pointerWorld);
  const closingPreview =
    state.vertices.length >= 3 &&
    distance(state.pointerWorld, state.vertices[0]) <=
      INTERACTION.closeSnapRadius / state.camera.zoom;
  const invalidClosingPreview =
    closingPreview &&
    (!canClosePolygon(state.vertices).ok ||
      Boolean(findPolygonCounterweightCollision(state.vertices)));
  state.invalidPreview =
    state.mode === 'draw' &&
    !state.closed &&
    (invalidClosingPreview ||
      outsideGarden ||
      wouldSelfIntersect(state.vertices, state.pointerWorld) ||
      Boolean(
        findCounterweightCollision(state.pointerWorld) ||
        (state.vertices.length > 0 &&
          findCounterweightCollision(
            state.pointerWorld,
            state.vertices[state.vertices.length - 1]
          ))
      ));

  const u = UNITS[state.unit];
  const ux = state.pointerWorld.x / u.pxPerUnit;
  const uy = -state.pointerWorld.y / u.pxPerUnit;
  const cellText = state.hoveredCell ? `  [${state.hoveredCell.label}]` : '';
  hudCoords.textContent = `x: ${ux.toFixed(2)}  y: ${uy.toFixed(2)} ${u.label}${cellText}`;
  readoutCell.textContent = state.hoveredCell ? state.hoveredCell.label : '—';
}

function updateReadouts() {
  const u = UNITS[state.unit];
  const currentAreaPx = polygonArea(state.vertices);
  const areaPx = state.closed ? currentAreaPx : 0;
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
  hudTargetArea.textContent = Number.isFinite(targetVal) && targetVal > 0
    ? targetVal.toFixed(2)
    : '—';
  hudTargetUnit.textContent = u.areaLabel;
  hudCurrentArea.textContent = (currentAreaPx / (u.pxPerUnit * u.pxPerUnit)).toFixed(2);
  hudCurrentUnit.textContent = u.areaLabel;
  const result = validateAreaAgainstTarget(areaVal, targetVal, 0.05);
  const wasChallengeCompleted = state.challengeCompleted;
  state.challengeCompleted = !state.challengeFailed && state.closed && result.matched;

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

  hudAttempts.textContent = String(state.attempts);
  updateDurabilityHud();

  if (state.challengeCompleted && !wasChallengeCompleted) {
    completeCurrentLevel();
  }
}

function updateTimerHud() {
  const totalSeconds = Math.ceil(
    Math.max(0, currentLevel().timeLimitSeconds - state.elapsedSeconds)
  );
  hudTimer.textContent = formatDuration(totalSeconds);
}

function formatDuration(totalSeconds) {
  totalSeconds = Math.floor(Math.max(0, totalSeconds));
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  const minutes = String(Math.floor(totalSeconds / 60) % 60).padStart(2, '0');
  const hours = Math.floor(totalSeconds / 3600);
  return hours > 0
    ? `${String(hours).padStart(2, '0')}:${minutes}:${seconds}`
    : `${minutes}:${seconds}`;
}

function setMode(mode) {
  state.mode = mode;
  btnDraw.classList.toggle('active', mode === 'draw');
  btnEdit.classList.toggle('active', mode === 'edit');
  canvas.style.cursor = mode === 'draw' ? 'crosshair' : 'grab';
}

function closePolygon() {
  if (state.closed || state.challengeFailed) return;

  const check = canClosePolygon(state.vertices);
  if (!check.ok) {
    setHint(check.reason, true);
    return;
  }
  const counterweight = findPolygonCounterweightCollision(state.vertices);
  if (counterweight) {
    recordCounterweightImpact(counterweight);
    return;
  }

  state.closed = true;
  state.invalidPreview = false;
  state.attempts += 1;
  state.durability = Math.max(0, state.durability - 10);
  if (state.durability === 0) {
    failCurrentLevel('durability');
  }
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
  if (state.challengeFailed) return;

  if (state.mode === 'edit') {
    const idx = findNearestVertexIndex(
      state.vertices,
      state.pointerWorld,
      INTERACTION.hitRadius / state.camera.zoom
    );
    if (idx !== -1) {
      state.dragVertex = idx;
      state.dragVertexLastWorld = { ...state.vertices[idx] };
      canvas.setPointerCapture(e.pointerId);
    }
    return;
  }

  // Draw mode
  if (state.closed) {
    return;
  }

  if (
    (state.currentLevelIndex === 1 || state.currentLevelIndex === 2) &&
    !isWithinRestrictedGarden(state.pointerWorld)
  ) {
    setHint('Stay inside the gold garden boundary to place survey points', true);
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

  const counterweight = findCounterweightCollision(state.pointerWorld) ||
    (state.vertices.length > 0 &&
      findCounterweightCollision(
        state.pointerWorld,
        state.vertices[state.vertices.length - 1]
      ));
  if (counterweight) {
    recordCounterweightImpact(counterweight);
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
  state.challengeStarted = true;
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

  if (state.challengeFailed) return;

  if (state.dragVertex !== -1) {
    const candidate = clampToRestrictedGarden(state.pointerWorld);
    const candidateVertices = state.vertices.map((vertex, index) =>
      index === state.dragVertex ? candidate : vertex
    );
    const previousIndex =
      state.dragVertex > 0
        ? state.dragVertex - 1
        : state.closed
        ? state.vertices.length - 1
        : -1;
    const nextIndex =
      state.dragVertex < state.vertices.length - 1
        ? state.dragVertex + 1
        : state.closed
        ? 0
        : -1;
    const tooCloseToNeighbor =
      (previousIndex !== -1 &&
        distance(candidate, state.vertices[previousIndex]) < 4) ||
      (nextIndex !== -1 && distance(candidate, state.vertices[nextIndex]) < 4);
    const invalidPath = state.closed
      ? tooCloseToNeighbor || !canClosePolygon(candidateVertices).ok
      : tooCloseToNeighbor ||
        wouldSelfIntersectAfterVertexMove(state.vertices, state.dragVertex, candidate);
    if (invalidPath) {
      setHint('Edit would make the boundary invalid', true);
      return;
    }

    const counterweight = findVertexCounterweightCollision(
      state.dragVertex,
      candidate
    ) || findCounterweightCollision(candidate, state.dragVertexLastWorld);
    if (counterweight) {
      recordCounterweightImpact(counterweight);
      return;
    }
    state.vertices[state.dragVertex] = candidate;
    state.dragVertexLastWorld = { ...candidate };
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
  state.isPanning = false;
  state.dragVertex = -1;
  state.dragVertexLastWorld = null;
  if (canvas.hasPointerCapture(e.pointerId)) {
    canvas.releasePointerCapture(e.pointerId);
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
btnLevels.addEventListener('click', () => openLevelSelection('resume'));
btnPause.addEventListener('click', openPauseMenu);
btnRestart.addEventListener('click', () => startLevel(state.currentLevelIndex));
btnMainMenu.addEventListener('click', openMainMenu);
document.getElementById('btn-menu-play').addEventListener('click', () => {
  startLevel(state.currentLevelIndex);
});
btnMenuResume.addEventListener('click', resumeGame);
document.getElementById('btn-menu-levels').addEventListener('click', () => {
  openLevelSelection('main');
});
document.getElementById('btn-menu-instructions').addEventListener('click', openInstructions);
document.getElementById('btn-instructions-back').addEventListener('click', openMainMenu);
document.getElementById('btn-instructions-start').addEventListener('click', () => {
  startLevel(state.currentLevelIndex);
});
document.getElementById('btn-pause-resume').addEventListener('click', resumeGame);
document.getElementById('btn-pause-restart').addEventListener('click', () => {
  startLevel(state.currentLevelIndex);
});
document.getElementById('btn-pause-levels').addEventListener('click', () => {
  openLevelSelection('pause');
});
document.getElementById('btn-pause-menu').addEventListener('click', openMainMenu);
document.getElementById('btn-close-levels').addEventListener('click', closeLevelSelection);
levelSelectDialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  closeLevelSelection();
});
pauseDialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  resumeGame();
});
instructionsDialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  openMainMenu();
});
mainMenuDialog.addEventListener('cancel', (event) => {
  event.preventDefault();
});
completionDialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  openMainMenu();
});
document.getElementById('btn-completion-levels').addEventListener('click', () => {
  openLevelSelection('main');
});
document.getElementById('btn-completion-menu').addEventListener('click', openMainMenu);
document.getElementById('btn-replay-level').addEventListener('click', () => {
  startLevel(state.currentLevelIndex);
});
btnNextLevel.addEventListener('click', () => {
  startLevel(state.currentLevelIndex + 1);
});

unitSelect.addEventListener('change', (e) => {
  state.unit = e.target.value;
  setTargetForCurrentUnit();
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

toggleAudio.addEventListener('change', async (e) => {
  try {
    await soundManager.setEnabled(e.target.checked);
  } catch (error) {
    e.target.checked = false;
    console.error('Unable to initialize game audio:', error);
    setHint('Game audio could not be started in this browser', true);
  }
});

// Keyboard Shortcuts & Continuous Controls
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  if (
    mainMenuDialog.open ||
    instructionsDialog.open ||
    pauseDialog.open ||
    levelSelectDialog.open ||
    completionDialog.open
  ) return;
  if (state.challengeFailed) return;

  const key = e.key.toLowerCase();
  pressedKeys.add(key);

  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
    e.preventDefault();
  }

  if (key === 'e') setMode('edit');
  else if (key === 'enter' || key === 'c') {
    e.preventDefault();
    closePolygon();
  }
  else if (key === 'escape') {
    e.preventDefault();
    openPauseMenu();
  }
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
startLevel(0, false);
openMainMenu();
engine.start();
