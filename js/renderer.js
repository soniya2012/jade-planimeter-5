import { COLORS, GRID, INTERACTION } from './config.js';
import { polygonCentroid, solveTwoBoneIK } from './geometry.js';

export function renderScene(ctx, width, height, state) {
  ctx.clearRect(0, 0, width, height);

  // Background fill
  ctx.fillStyle = COLORS.background;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(width * 0.5, height * 0.5);
  ctx.scale(state.camera.zoom, state.camera.zoom);
  ctx.translate(-state.camera.x, -state.camera.y);

  if (state.showGrid) {
    drawGrid(ctx, width, height, state);
  }

  drawPolygon(ctx, state);
  drawRubberBand(ctx, state);
  drawVertices(ctx, state);
  drawCentroid(ctx, state);

  if (state.showArm) {
    drawPlanimeterArm(ctx, width, height, state);
  }

  ctx.restore();

  if (state.pointerInside && state.mode === 'draw' && !state.isPanning) {
    drawCrosshair(ctx, width, height, state.pointerScreen);
  }
}

function drawGrid(ctx, width, height, state) {
  const halfW = (width * 0.5) / state.camera.zoom;
  const halfH = (height * 0.5) / state.camera.zoom;
  const left = state.camera.x - halfW;
  const right = state.camera.x + halfW;
  const top = state.camera.y - halfH;
  const bottom = state.camera.y + halfH;

  const step = GRID.minorSpacing;
  const majorStep = step * GRID.majorEvery;
  const lineWidth = 1 / state.camera.zoom;

  ctx.lineWidth = lineWidth;

  // Minor grid
  ctx.strokeStyle = COLORS.gridMinor;
  ctx.beginPath();
  for (let x = Math.floor(left / step) * step; x <= right; x += step) {
    ctx.moveTo(x, top);
    ctx.lineTo(x, bottom);
  }
  for (let y = Math.floor(top / step) * step; y <= bottom; y += step) {
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
  }
  ctx.stroke();

  // Major grid
  ctx.strokeStyle = COLORS.gridMajor;
  ctx.beginPath();
  for (let x = Math.floor(left / majorStep) * majorStep; x <= right; x += majorStep) {
    ctx.moveTo(x, top);
    ctx.lineTo(x, bottom);
  }
  for (let y = Math.floor(top / majorStep) * majorStep; y <= bottom; y += majorStep) {
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
  }
  ctx.stroke();

  // Origin axes
  ctx.strokeStyle = COLORS.axis;
  ctx.lineWidth = 1.5 / state.camera.zoom;
  ctx.beginPath();
  ctx.moveTo(left, 0);
  ctx.lineTo(right, 0);
  ctx.moveTo(0, top);
  ctx.lineTo(0, bottom);
  ctx.stroke();
}

function drawPolygon(ctx, state) {
  const pts = state.vertices;
  if (pts.length === 0) return;

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  if (state.closed && pts.length >= 3) {
    ctx.closePath();
    ctx.fillStyle = COLORS.polyFill;
    ctx.fill();
  }

  ctx.strokeStyle = COLORS.polyStroke;
  ctx.lineWidth = 2.2 / state.camera.zoom;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

function drawRubberBand(ctx, state) {
  if (state.mode !== 'draw' || state.closed || !state.pointerInside) return;
  const pts = state.vertices;
  if (pts.length === 0) return;

  const last = pts[pts.length - 1];
  ctx.save();
  ctx.setLineDash([6 / state.camera.zoom, 6 / state.camera.zoom]);
  ctx.strokeStyle = COLORS.rubberBand;
  ctx.lineWidth = 1.5 / state.camera.zoom;
  ctx.beginPath();
  ctx.moveTo(last.x, last.y);
  ctx.lineTo(state.pointerWorld.x, state.pointerWorld.y);
  ctx.stroke();
  ctx.restore();
}

function drawVertices(ctx, state) {
  const r = INTERACTION.vertexRadius / state.camera.zoom;
  const lineW = 2 / state.camera.zoom;

  for (let i = 0; i < state.vertices.length; i++) {
    const p = state.vertices[i];
    const isHovered = i === state.hoveredVertex || i === state.dragVertex;
    const isFirst = i === 0 && !state.closed && state.vertices.length >= 3;

    ctx.beginPath();
    ctx.arc(p.x, p.y, isHovered ? r * 1.35 : r, 0, Math.PI * 2);
    ctx.fillStyle = isHovered ? COLORS.vertexHover : COLORS.vertexFill;
    ctx.fill();
    ctx.lineWidth = lineW;
    ctx.strokeStyle = isHovered
      ? COLORS.vertexHover
      : isFirst
      ? COLORS.vertexFirst
      : COLORS.vertexStroke;
    ctx.stroke();
  }
}

function drawCentroid(ctx, state) {
  if (!state.closed || state.vertices.length < 3) return;
  const c = polygonCentroid(state.vertices);
  if (!c) return;

  const size = 6 / state.camera.zoom;
  ctx.save();
  ctx.strokeStyle = COLORS.centroid;
  ctx.lineWidth = 1.5 / state.camera.zoom;
  ctx.beginPath();
  ctx.moveTo(c.x - size, c.y);
  ctx.lineTo(c.x + size, c.y);
  ctx.moveTo(c.x, c.y - size);
  ctx.lineTo(c.x, c.y + size);
  ctx.stroke();
  ctx.restore();
}

function drawPlanimeterArm(ctx, width, height, state) {
  // Anchor the polar pivot near the lower-left in world space
  const anchorWorld = {
    x: state.camera.x - (width * 0.36) / state.camera.zoom,
    y: state.camera.y + (height * 0.32) / state.camera.zoom,
  };

  const target = state.armTarget;
  const len1 = Math.max(width, height) * 0.42 / state.camera.zoom;
  const len2 = Math.max(width, height) * 0.42 / state.camera.zoom;
  const elbow = solveTwoBoneIK(anchorWorld, target, len1, len2, -1);

  ctx.save();
  ctx.lineCap = 'round';

  // Pole arm
  ctx.strokeStyle = COLORS.armPrimary;
  ctx.lineWidth = 3 / state.camera.zoom;
  ctx.beginPath();
  ctx.moveTo(anchorWorld.x, anchorWorld.y);
  ctx.lineTo(elbow.x, elbow.y);
  ctx.stroke();

  // Tracer arm
  ctx.strokeStyle = COLORS.armSecondary;
  ctx.lineWidth = 2.2 / state.camera.zoom;
  ctx.beginPath();
  ctx.moveTo(elbow.x, elbow.y);
  ctx.lineTo(target.x, target.y);
  ctx.stroke();

  // Pivot & elbow joints
  const pivotR = 5 / state.camera.zoom;
  ctx.fillStyle = COLORS.armPivot;
  ctx.beginPath();
  ctx.arc(anchorWorld.x, anchorWorld.y, pivotR, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = COLORS.vertexStroke;
  ctx.beginPath();
  ctx.arc(elbow.x, elbow.y, pivotR * 0.75, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawCrosshair(ctx, width, height, pointerScreen) {
  ctx.save();
  ctx.strokeStyle = COLORS.crosshair;
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.moveTo(pointerScreen.x, 0);
  ctx.lineTo(pointerScreen.x, height);
  ctx.moveTo(0, pointerScreen.y);
  ctx.lineTo(width, pointerScreen.y);
  ctx.stroke();
  ctx.restore();
}
