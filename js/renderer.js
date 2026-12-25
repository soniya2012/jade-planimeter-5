import {
  COLORS,
  COURTYARD,
  GRID,
  INTERACTION,
  LEVEL_2_GARDEN_BOUNDS,
  LEVEL_3_GARDEN_BOUNDS,
  SPOTLIGHT,
} from './config.js';
import { columnLabel, polygonCentroid, solveTwoBoneIK } from './geometry.js';
import { worldToScreen } from './state.js';

let spotlightSnapshot = null;

export function renderScene(ctx, width, height, state) {
  ctx.clearRect(0, 0, width, height);

  // Decorative imperial backdrop (screen-space for rich depth & parallax)
  drawImperialBackdrop(ctx, width, height, state);

  ctx.save();
  ctx.translate(width * 0.5, height * 0.5);
  ctx.scale(state.camera.zoom, state.camera.zoom);
  ctx.translate(-state.camera.x, -state.camera.y);

  // Tiered stone terrace platforms & jade courtyard floor
  drawStonePlatforms(ctx, state);
  drawJadeTiles(ctx, state);
  if (state.currentLevelIndex === 1 || state.currentLevelIndex === 2) {
    drawGardenBoundary(
      ctx,
      state,
      state.currentLevelIndex === 2 ? LEVEL_3_GARDEN_BOUNDS : LEVEL_2_GARDEN_BOUNDS,
      state.currentLevelIndex === 2 ? 'IMPERIAL GARDEN LIMIT' : 'GARDEN SURVEY LIMIT'
    );
  }

  if (state.showTerritory && state.closed && state.territory.cells.length > 0) {
    drawTerritoryCells(ctx, state.territory);
  }

  if (state.showGrid) {
    drawGrid(ctx, width, height, state);
    drawGridCoordinates(ctx, state);
  }

  if (state.pointerInside && state.hoveredCell && !state.isPanning) {
    drawHoveredCell(ctx, state.hoveredCell, state.pulsePhase);
  }

  if (state.showTerritory && state.closed && state.territory.edges.length > 0) {
    drawTerritoryBoundary(ctx, state.territory, state.pulsePhase);
  }

  // Ornate garden accents around the terrace perimeter
  drawBalustrades(ctx);
  drawLanterns(ctx, state.pulsePhase);

  // Measurement overlays
  drawPolygon(ctx, state);
  drawRubberBand(ctx, state);
  drawVertices(ctx, state);
  drawCentroid(ctx, state);

  if (state.showArm) {
    drawPlanimeterArm(ctx, width, height, state);
  }

  drawParticles(ctx, state.particles);

  if (state.counterweights.length > 0) {
    drawCounterweights(ctx, state);
  }

  ctx.restore();

  // Foreground drifting blossom petals
  drawBlossomPetals(ctx, width, height, state.pulsePhase);

  if (state.currentLevelIndex === 1) {
    drawRotatingSpotlight(ctx, width, height, state);
  }

  if (state.pointerInside && state.mode === 'draw' && !state.isPanning) {
    drawCrosshair(ctx, width, height, state.pointerScreen);
  }
}

function drawGardenBoundary(ctx, state, bounds, label) {
  const { minX, minY, maxX, maxY } = bounds;
  ctx.save();
  ctx.setLineDash([10 / state.camera.zoom, 7 / state.camera.zoom]);
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.82)';
  ctx.lineWidth = 2 / state.camera.zoom;
  ctx.strokeRect(minX, minY, maxX - minX, maxY - minY);
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(253, 230, 138, 0.88)';
  ctx.font = `${11 / state.camera.zoom}px "JetBrains Mono", Consolas, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(label, 0, minY - 7 / state.camera.zoom);
  ctx.restore();
}

function drawRotatingSpotlight(ctx, width, height, state) {
  const canvas = ctx.canvas;
  if (!spotlightSnapshot) spotlightSnapshot = document.createElement('canvas');
  if (spotlightSnapshot.width !== canvas.width || spotlightSnapshot.height !== canvas.height) {
    spotlightSnapshot.width = canvas.width;
    spotlightSnapshot.height = canvas.height;
  }

  const snapshotCtx = spotlightSnapshot.getContext('2d');
  snapshotCtx.drawImage(canvas, 0, 0);

  ctx.save();
  ctx.fillStyle = `rgba(3, 8, 7, ${SPOTLIGHT.darkness})`;
  ctx.fillRect(0, 0, width, height);

  const center = worldToScreen(state, 0, 0, width, height);
  const radius = SPOTLIGHT.radius * state.camera.zoom;
  const startAngle = state.spotlightAngle - SPOTLIGHT.halfAngle;
  const endAngle = state.spotlightAngle + SPOTLIGHT.halfAngle;

  ctx.beginPath();
  ctx.moveTo(center.x, center.y);
  ctx.arc(center.x, center.y, radius, startAngle, endAngle);
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(spotlightSnapshot, 0, 0, width, height);

  const glow = ctx.createRadialGradient(center.x, center.y, 18, center.x, center.y, radius);
  glow.addColorStop(0, 'rgba(251, 191, 36, 0.06)');
  glow.addColorStop(1, 'rgba(251, 191, 36, 0.02)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = 'rgba(253, 230, 138, 0.42)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(center.x, center.y);
  ctx.lineTo(center.x + Math.cos(startAngle) * radius, center.y + Math.sin(startAngle) * radius);
  ctx.arc(center.x, center.y, radius, startAngle, endAngle);
  ctx.lineTo(center.x, center.y);
  ctx.stroke();
  ctx.restore();
}

function drawCounterweights(ctx, state) {
  const zoom = state.camera.zoom;
  for (const counterweight of state.counterweights) {
    const pulse = 0.5 + Math.sin(state.obstacleTime * 5 + counterweight.phase) * 0.18;
    const shake = Math.sin(state.obstacleTime * 70) * counterweight.impact * 3 / zoom;
    const radius = counterweight.radius;

    ctx.save();
    ctx.translate(counterweight.x + shake, counterweight.y);

    ctx.fillStyle = `rgba(248, 113, 113, ${(0.07 + pulse * 0.08).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(0, 0, counterweight.collisionRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.setLineDash([5 / zoom, 4 / zoom]);
    ctx.strokeStyle = `rgba(248, 113, 113, ${(0.48 + pulse * 0.35).toFixed(2)})`;
    ctx.lineWidth = 1.5 / zoom;
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.rotate(state.obstacleTime * counterweight.speed * 0.22 + counterweight.phase);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
    drawCounterweightShape(ctx, radius + 2 / zoom, 4 / zoom);
    ctx.fill();

    const stone = ctx.createLinearGradient(-radius, -radius, radius, radius);
    stone.addColorStop(0, '#89928a');
    stone.addColorStop(0.45, '#56615b');
    stone.addColorStop(1, '#26332e');
    ctx.fillStyle = stone;
    drawCounterweightShape(ctx, radius, 0);
    ctx.fill();
    ctx.strokeStyle = counterweight.impact > 0
      ? `rgba(248, 113, 113, ${0.7 + counterweight.impact * 0.3})`
      : 'rgba(212, 175, 55, 0.8)';
    ctx.lineWidth = 2 / zoom;
    ctx.stroke();

    ctx.strokeStyle = counterweight.impact > 0
      ? 'rgba(254, 202, 202, 0.95)'
      : 'rgba(21, 30, 26, 0.92)';
    ctx.lineWidth = 1.7 / zoom;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-radius * 0.05, radius * 0.05);
    ctx.lineTo(radius * 0.12, -radius * 0.2);
    ctx.lineTo(-radius * 0.1, -radius * 0.42);
    ctx.lineTo(radius * 0.08, -radius * 0.72);
    ctx.moveTo(radius * 0.1, -radius * 0.2);
    ctx.lineTo(radius * 0.48, -radius * 0.28);
    if (counterweight.crackLevel > 0.5) {
      ctx.moveTo(-radius * 0.1, -radius * 0.42);
      ctx.lineTo(-radius * 0.5, -radius * 0.34);
    }
    if (counterweight.crackLevel > 0.75) {
      ctx.moveTo(radius * 0.12, -radius * 0.2);
      ctx.lineTo(radius * 0.38, radius * 0.16);
    }
    ctx.stroke();

    ctx.fillStyle = 'rgba(212, 175, 55, 0.82)';
    ctx.beginPath();
    ctx.arc(0, 0, 2.5 / zoom, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = `rgba(248, 113, 113, ${(0.65 + pulse * 0.25).toFixed(2)})`;
    ctx.font = `${8 / zoom}px "JetBrains Mono", Consolas, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('COUNTERWEIGHT', counterweight.x, counterweight.y + radius + 8 / zoom);
    ctx.restore();
  }
}

function drawCounterweightShape(ctx, radius, offsetY) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2 - Math.PI / 8;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius + offsetY;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawImperialBackdrop(ctx, width, height, state) {
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, COLORS.skyTop);
  sky.addColorStop(0.48, COLORS.skyMid);
  sky.addColorStop(1, COLORS.skyHorizon);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  // Soft moon glow in upper center-right
  const moonX = width * 0.72;
  const moonY = height * 0.18;
  const moonGlow = ctx.createRadialGradient(moonX, moonY, 8, moonX, moonY, 150);
  moonGlow.addColorStop(0, 'rgba(236, 253, 245, 0.28)');
  moonGlow.addColorStop(0.35, 'rgba(110, 231, 183, 0.09)');
  moonGlow.addColorStop(1, 'rgba(110, 231, 183, 0)');
  ctx.fillStyle = moonGlow;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 150, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(236, 253, 245, 0.22)';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 24, 0, Math.PI * 2);
  ctx.fill();

  // Distant mountain silhouettes with subtle camera parallax
  const px = state.camera.x * 0.08;
  ctx.fillStyle = COLORS.mountainFar;
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(0, height * 0.36);
  ctx.quadraticCurveTo(width * 0.18 - px, height * 0.16, width * 0.38 - px, height * 0.34);
  ctx.quadraticCurveTo(width * 0.62 - px, height * 0.2, width * 0.82 - px, height * 0.35);
  ctx.quadraticCurveTo(width * 0.94 - px, height * 0.24, width, height * 0.32);
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();

  // Near misty ridge & distant pagoda roofline
  const px2 = state.camera.x * 0.14;
  ctx.fillStyle = COLORS.mountainNear;
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(0, height * 0.5);
  ctx.quadraticCurveTo(width * 0.24 - px2, height * 0.36, width * 0.52 - px2, height * 0.48);
  ctx.quadraticCurveTo(width * 0.78 - px2, height * 0.34, width, height * 0.46);
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();

  // Subtle decorative pagoda silhouette on the far left ridge
  drawPagodaSilhouette(ctx, width * 0.16 - px2, height * 0.41, 0.8);
}

function drawPagodaSilhouette(ctx, x, y, scale) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#081714';

  // Three tiered curved eaves
  for (let i = 0; i < 3; i++) {
    const w = 52 - i * 10;
    const tierY = -i * 22;
    ctx.beginPath();
    ctx.moveTo(-w * 0.7, tierY);
    ctx.quadraticCurveTo(0, tierY - 8, w * 0.7, tierY);
    ctx.lineTo(w, tierY - 12);
    ctx.quadraticCurveTo(0, tierY - 4, -w, tierY - 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-w * 0.38, tierY - 18, w * 0.76, 18);
  }
  // Spire
  ctx.fillRect(-2, -88, 4, 28);
  ctx.restore();
}

function drawStonePlatforms(ctx) {
  // Outer carved stone terrace platform
  drawStoneSlab(ctx, -460, -290, 920, 580, 18);
  // Middle stepped stone border
  drawStoneSlab(ctx, -420, -255, 840, 510, 12);
  // Inner raised courtyard foundation
  drawStoneSlab(ctx, -380, -220, 760, 440, 6);
}

function drawStoneSlab(ctx, x, y, w, h, radius) {
  // Drop shadow
  ctx.fillStyle = COLORS.stoneShadow;
  roundRect(ctx, x + 8, y + 12, w, h, radius);
  ctx.fill();

  // Stone body gradient
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, COLORS.stoneLight);
  grad.addColorStop(0.5, COLORS.stoneBase);
  grad.addColorStop(1, COLORS.stoneDark);
  ctx.fillStyle = grad;
  roundRect(ctx, x, y, w, h, radius);
  ctx.fill();

  // Chiseled bevel rim
  ctx.strokeStyle = COLORS.stoneEdge;
  ctx.lineWidth = 2;
  roundRect(ctx, x + 1, y + 1, w - 2, h - 2, radius);
  ctx.stroke();

  // Subtle carved stone mortar lines along the slab perimeter
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let mx = x + 60; mx < x + w - 40; mx += 80) {
    ctx.moveTo(mx, y);
    ctx.lineTo(mx, y + 14);
    ctx.moveTo(mx, y + h - 14);
    ctx.lineTo(mx, y + h);
  }
  ctx.stroke();
}

function drawJadeTiles(ctx) {
  const startX = -360;
  const startY = -200;
  const cols = 18;
  const rows = 10;
  const tile = GRID.minorSpacing * 2; // 40px world units

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tx = startX + c * tile;
      const ty = startY + r * tile;
      const isAlt = (r + c) % 2 === 0;

      ctx.fillStyle = isAlt ? COLORS.jadeTileA : COLORS.jadeTileB;
      ctx.fillRect(tx, ty, tile, tile);

      // Subtle glossy bevel inside each jade tile
      ctx.strokeStyle = COLORS.jadeTileHighlight;
      ctx.lineWidth = 1;
      ctx.strokeRect(tx + 2, ty + 2, tile - 4, tile - 4);

      // Delicate gold diamond inlay every second alternating tile
      if ((r + c) % 4 === 0) {
        const cx = tx + tile * 0.5;
        const cy = ty + tile * 0.5;
        const d = 5;
        ctx.strokeStyle = COLORS.jadeTileInlay;
        ctx.beginPath();
        ctx.moveTo(cx, cy - d);
        ctx.lineTo(cx + d, cy);
        ctx.lineTo(cx, cy + d);
        ctx.lineTo(cx - d, cy);
        ctx.closePath();
        ctx.stroke();
      }
    }
  }

  // Gold-rimmed courtyard border
  ctx.strokeStyle = COLORS.goldSoft;
  ctx.lineWidth = 2;
  ctx.strokeRect(startX, startY, cols * tile, rows * tile);
}

function drawGridCoordinates(ctx, state) {
  const { startX, startY, cols, rows, tile } = COURTYARD;
  ctx.save();
  ctx.font = '600 10px "JetBrains Mono", Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let c = 0; c < cols; c++) {
    const isActive = state.hoveredCell && state.hoveredCell.col === c;
    ctx.fillStyle = isActive ? COLORS.vertexHover : 'rgba(212, 175, 55, 0.72)';
    const x = startX + (c + 0.5) * tile;
    ctx.fillText(columnLabel(c), x, startY - 12);
    ctx.fillText(columnLabel(c), x, startY + rows * tile + 12);
  }

  for (let r = 0; r < rows; r++) {
    const isActive = state.hoveredCell && state.hoveredCell.row === r;
    ctx.fillStyle = isActive ? COLORS.vertexHover : 'rgba(212, 175, 55, 0.72)';
    const y = startY + (r + 0.5) * tile;
    ctx.fillText(String(r + 1), startX - 14, y);
    ctx.fillText(String(r + 1), startX + cols * tile + 14, y);
  }
  ctx.restore();
}

function drawHoveredCell(ctx, cell, pulsePhase) {
  const { startX, startY, tile } = COURTYARD;
  const x = startX + cell.col * tile;
  const y = startY + cell.row * tile;
  const pulse = 0.65 + Math.sin(pulsePhase * 1.4) * 0.25;

  ctx.save();
  ctx.fillStyle = 'rgba(251, 191, 36, 0.12)';
  ctx.fillRect(x, y, tile, tile);

  ctx.strokeStyle = `rgba(251, 191, 36, ${pulse.toFixed(2)})`;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, tile - 2, tile - 2);
  ctx.restore();
}

function drawTerritoryCells(ctx, territory) {
  const { startX, startY, tile } = COURTYARD;
  ctx.save();
  for (const { col, row } of territory.cells) {
    const x = startX + col * tile;
    const y = startY + row * tile;

    ctx.fillStyle = 'rgba(52, 211, 153, 0.22)';
    ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);

    // Subtle inner jade seal dot
    ctx.fillStyle = 'rgba(110, 231, 183, 0.55)';
    ctx.beginPath();
    ctx.arc(x + tile * 0.5, y + tile * 0.5, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawTerritoryBoundary(ctx, territory, pulsePhase) {
  const glow = 0.72 + Math.sin(pulsePhase * 1.4) * 0.22;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Outer emerald-gold aura pass
  ctx.strokeStyle = `rgba(52, 211, 153, ${(glow * 0.45).toFixed(2)})`;
  ctx.lineWidth = 8;
  ctx.shadowColor = 'rgba(52, 211, 153, 0.75)';
  ctx.shadowBlur = 16;
  ctx.beginPath();
  for (const [x1, y1, x2, y2] of territory.edges) {
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();

  // Crisp luminous gold inner core pass
  ctx.strokeStyle = `rgba(253, 224, 71, ${glow.toFixed(2)})`;
  ctx.lineWidth = 2.6;
  ctx.shadowColor = 'rgba(251, 191, 36, 0.8)';
  ctx.shadowBlur = 10;
  ctx.beginPath();
  for (const [x1, y1, x2, y2] of territory.edges) {
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();
  ctx.restore();
}

function drawParticles(ctx, particles) {
  if (!particles || particles.length === 0) return;
  ctx.save();
  for (const p of particles) {
    const alpha = Math.max(0, Math.min(1, p.life / p.maxLife));
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.45 + alpha * 0.55), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBalustrades(ctx) {
  const posts = [
    [-420, -255], [0, -255], [420, -255],
    [-420, 255], [0, 255], [420, 255],
    [-420, 0], [420, 0],
  ];

  for (const [px, py] of posts) {
    ctx.fillStyle = COLORS.stoneLight;
    ctx.strokeStyle = COLORS.goldSoft;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, py, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Jade finial center
    ctx.fillStyle = '#34d399';
    ctx.beginPath();
    ctx.arc(px, py, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawLanterns(ctx, pulsePhase) {
  const corners = [
    [-440, -275], [440, -275],
    [-440, 275], [440, 275],
  ];
  const flicker = 0.85 + Math.sin(pulsePhase * 0.8) * 0.15;

  for (const [lx, ly] of corners) {
    const r = 48 * flicker;
    const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, r);
    glow.addColorStop(0, COLORS.lanternGlow);
    glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(lx, ly, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(lx, ly, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBlossomPetals(ctx, width, height, pulsePhase) {
  const count = 14;
  ctx.fillStyle = COLORS.petal;
  for (let i = 0; i < count; i++) {
    const seed = i * 97.31;
    const x = ((seed * 13 + pulsePhase * (18 + (i % 4) * 5)) % (width + 60)) - 30;
    const y = ((seed * 7 + pulsePhase * (10 + (i % 3) * 4)) % (height + 40)) - 20;
    const rx = 3 + (i % 2);
    const ry = 1.6;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(pulsePhase * 0.5 + seed);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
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
  ctx.strokeStyle = state.invalidPreview ? '#f87171' : COLORS.rubberBand;
  ctx.lineWidth = (state.invalidPreview ? 2.2 : 1.5) / state.camera.zoom;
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
  // Node A: Anchor jade tablet seated near lower-left of the courtyard view
  const anchorNode = {
    x: state.camera.x - (width * 0.34) / state.camera.zoom,
    y: state.camera.y + (height * 0.29) / state.camera.zoom,
  };

  // Node B: Tracer jade tablet smoothly following the cursor/active vertex
  const tracerNode = state.armTarget;

  const span = Math.max(width, height) * 0.42;
  const len1 = span / state.camera.zoom;
  const len2 = span / state.camera.zoom;
  const elbow = solveTwoBoneIK(anchorNode, tracerNode, len1, len2, -1);

  const scale = 1 / state.camera.zoom;

  ctx.save();

  // Connecting arm shadows
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.lineWidth = 10 * scale;
  ctx.beginPath();
  ctx.moveTo(anchorNode.x + 3 * scale, anchorNode.y + 5 * scale);
  ctx.lineTo(elbow.x + 3 * scale, elbow.y + 5 * scale);
  ctx.lineTo(tracerNode.x + 3 * scale, tracerNode.y + 5 * scale);
  ctx.stroke();

  // Pole arm (dark brass core + gold highlight + jade inlay strip)
  drawConnectingArm(ctx, anchorNode, elbow, scale, '#3b2f16', '#d4af37', '#34d399');
  // Tracer arm
  drawConnectingArm(ctx, elbow, tracerNode, scale, '#1d3a31', '#6ee7b7', '#d4af37');

  // Elbow articulation joint with rotating collar
  drawBoundaryWheel(ctx, elbow.x, elbow.y, 13 * scale, -state.wheelAnglePole * 1.4, scale);
  ctx.fillStyle = '#0f241e';
  ctx.strokeStyle = '#d4af37';
  ctx.lineWidth = 2 * scale;
  ctx.beginPath();
  ctx.arc(elbow.x, elbow.y, 6.5 * scale, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Two-node jade tablets with rotating boundary wheels
  drawJadeTabletNode(
    ctx,
    anchorNode.x,
    anchorNode.y,
    24 * scale,
    18 * scale,
    state.wheelAnglePole,
    scale,
    'POLE'
  );

  const armAngle = Math.atan2(tracerNode.y - elbow.y, tracerNode.x - elbow.x);
  drawJadeTabletNode(
    ctx,
    tracerNode.x,
    tracerNode.y,
    20 * scale,
    15 * scale,
    state.wheelAngleTracer,
    scale,
    null,
    armAngle
  );

  ctx.restore();
}

function drawConnectingArm(ctx, a, b, scale, baseColor, rimColor, inlayColor) {
  // Outer bevel bar
  ctx.strokeStyle = baseColor;
  ctx.lineWidth = 8.5 * scale;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();

  // Metallic rim
  ctx.strokeStyle = rimColor;
  ctx.lineWidth = 5 * scale;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();

  // Central jade/gold inlay channel
  ctx.strokeStyle = inlayColor;
  ctx.lineWidth = 1.6 * scale;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

function drawBoundaryWheel(ctx, cx, cy, radius, angle, scale) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  // Outer brass rim
  ctx.strokeStyle = 'rgba(212, 175, 55, 0.85)';
  ctx.lineWidth = 2.2 * scale;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();

  // Rotating notched spokes
  const spokes = 6;
  ctx.strokeStyle = 'rgba(110, 231, 183, 0.7)';
  ctx.lineWidth = 1.2 * scale;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * radius * 0.25, Math.sin(a) * radius * 0.25);
    ctx.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
    ctx.stroke();
  }

  ctx.restore();
}

function drawJadeTabletNode(ctx, x, y, w, h, wheelAngle, scale, label, rotation = 0) {
  // Rotating boundary wheel underneath the jade tablet
  drawBoundaryWheel(ctx, x, y, Math.max(w, h) * 0.92, wheelAngle, scale);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);

  // Drop shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
  roundRect(ctx, -w + 2 * scale, -h + 3 * scale, w * 2, h * 2, 6 * scale);
  ctx.fill();

  // Carved jade tablet body
  const grad = ctx.createLinearGradient(-w, -h, w, h);
  grad.addColorStop(0, '#1c5a49');
  grad.addColorStop(0.5, '#123c31');
  grad.addColorStop(1, '#0c2720');
  ctx.fillStyle = grad;
  roundRect(ctx, -w, -h, w * 2, h * 2, 6 * scale);
  ctx.fill();

  // Gold bezel frame
  ctx.strokeStyle = '#d4af37';
  ctx.lineWidth = 1.8 * scale;
  roundRect(ctx, -w, -h, w * 2, h * 2, 6 * scale);
  ctx.stroke();

  // Inner etched border
  ctx.strokeStyle = 'rgba(110, 231, 183, 0.35)';
  ctx.lineWidth = 1 * scale;
  roundRect(ctx, -w + 4 * scale, -h + 4 * scale, (w - 4 * scale) * 2, (h - 4 * scale) * 2, 3 * scale);
  ctx.stroke();

  // Central pivot rivet
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(0, 0, 3.2 * scale, 0, Math.PI * 2);
  ctx.fill();

  if (label) {
    ctx.fillStyle = 'rgba(236, 253, 245, 0.78)';
    ctx.font = `700 ${Math.max(7, Math.round(8 * scale))}px "JetBrains Mono", Consolas, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(label, 0, h - 2 * scale);
  }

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
