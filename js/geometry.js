export function distance(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function distanceToSegment(point, start, end) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return distance(point, start);

  const projection = Math.min(
    1,
    Math.max(0, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared)
  );
  return distance(point, {
    x: start.x + projection * dx,
    y: start.y + projection * dy,
  });
}

export function segmentIntersectsCircle(start, end, center, radius) {
  return distanceToSegment(center, start, end) <= radius;
}

export function segmentsWithinDistance(a, b, c, d, radius) {
  return (
    segmentsIntersect(a, b, c, d) ||
    distanceToSegment(a, c, d) <= radius ||
    distanceToSegment(b, c, d) <= radius ||
    distanceToSegment(c, a, b) <= radius ||
    distanceToSegment(d, a, b) <= radius
  );
}

/**
 * Signed area using the shoelace formula.
 * Positive for counter-clockwise (in math coords), magnitude is always true area.
 */
export function signedArea(points) {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum * 0.5;
}

export function polygonArea(points) {
  return Math.abs(signedArea(points));
}

/**
 * Validates a measured area (from the shoelace formula) against a target area.
 */
export function validateAreaAgainstTarget(actualArea, targetArea, toleranceRatio = 0.05) {
  if (!Number.isFinite(targetArea) || targetArea <= 0) {
    return { status: 'none', delta: 0, pctError: 0, matched: false };
  }
  const delta = actualArea - targetArea;
  const pctError = Math.abs(delta) / targetArea;
  if (actualArea <= 0) {
    return { status: 'waiting', delta, pctError, matched: false };
  }
  if (pctError <= toleranceRatio) {
    return { status: 'match', delta, pctError, matched: true };
  }
  return {
    status: delta < 0 ? 'under' : 'over',
    delta,
    pctError,
    matched: false,
  };
}

export function polygonPerimeter(points, closed = false) {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    total += distance(points[i], points[i + 1]);
  }
  if (closed && points.length >= 3) {
    total += distance(points[points.length - 1], points[0]);
  }
  return total;
}

export function polygonCentroid(points) {
  if (points.length === 0) return null;
  if (points.length < 3) {
    const avg = points.reduce(
      (acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }),
      { x: 0, y: 0 }
    );
    return { x: avg.x / points.length, y: avg.y / points.length };
  }

  let cx = 0;
  let cy = 0;
  let twiceArea = 0;

  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const cross = a.x * b.y - b.x * a.y;
    twiceArea += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }

  if (Math.abs(twiceArea) < 1e-6) {
    return { x: points[0].x, y: points[0].y };
  }

  const factor = 1 / (3 * twiceArea);
  return { x: cx * factor, y: cy * factor };
}

export function findNearestVertexIndex(points, target, maxDistance) {
  let bestIdx = -1;
  let bestDist = maxDistance;
  for (let i = 0; i < points.length; i++) {
    const d = distance(points[i], target);
    if (d <= bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function snapToGrid(point, step) {
  return {
    x: Math.round(point.x / step) * step,
    y: Math.round(point.y / step) * step,
  };
}

function orient(a, b, c) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function onSegment(a, b, p) {
  return (
    Math.min(a.x, b.x) - 1e-6 <= p.x &&
    p.x <= Math.max(a.x, b.x) + 1e-6 &&
    Math.min(a.y, b.y) - 1e-6 <= p.y &&
    p.y <= Math.max(a.y, b.y) + 1e-6
  );
}

/**
 * Returns true if segment (a, b) intersects segment (c, d).
 */
export function segmentsIntersect(a, b, c, d) {
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);

  if (o1 * o2 < -1e-6 && o3 * o4 < -1e-6) return true;
  if (Math.abs(o1) <= 1e-6 && onSegment(a, b, c)) return true;
  if (Math.abs(o2) <= 1e-6 && onSegment(a, b, d)) return true;
  if (Math.abs(o3) <= 1e-6 && onSegment(c, d, a)) return true;
  if (Math.abs(o4) <= 1e-6 && onSegment(c, d, b)) return true;
  return false;
}

/**
 * Returns true if adding a new segment from the last vertex to candidate
 * would intersect any existing non-adjacent edge.
 */
export function wouldSelfIntersect(vertices, candidate) {
  const n = vertices.length;
  if (n < 3) return false;
  const last = vertices[n - 1];

  // Check against edges [0..1], ..., [n-3..n-2] (skip adjacent edge [n-2..n-1])
  for (let i = 0; i < n - 2; i++) {
    if (segmentsIntersect(last, candidate, vertices[i], vertices[i + 1])) {
      return true;
    }
  }
  return false;
}

export function wouldSelfIntersectAfterVertexMove(vertices, index, candidate, closed = false) {
  if (index < 0 || index >= vertices.length) return true;
  const movedVertices = vertices.map((vertex, vertexIndex) =>
    vertexIndex === index ? candidate : vertex
  );
  const edgeCount = closed ? movedVertices.length : movedVertices.length - 1;

  for (let firstEdge = 0; firstEdge < edgeCount; firstEdge++) {
    const firstStart = movedVertices[firstEdge];
    const firstEnd = movedVertices[(firstEdge + 1) % movedVertices.length];
    for (let secondEdge = firstEdge + 1; secondEdge < edgeCount; secondEdge++) {
      if (
        secondEdge === firstEdge + 1 ||
        (closed && firstEdge === 0 && secondEdge === edgeCount - 1)
      ) {
        continue;
      }

      const secondStart = movedVertices[secondEdge];
      const secondEnd = movedVertices[(secondEdge + 1) % movedVertices.length];
      if (segmentsIntersect(firstStart, firstEnd, secondStart, secondEnd)) return true;
    }
  }

  return false;
}

/**
 * Checks whether closing the polygon back to vertices[0] forms a valid simple polygon.
 */
export function canClosePolygon(vertices) {
  const n = vertices.length;
  if (n < 3) return { ok: false, reason: 'Need at least 3 vertices to close' };

  const last = vertices[n - 1];
  const first = vertices[0];

  // Closing edge [last -> first] must not intersect non-adjacent edges [1..2] .. [n-3..n-2]
  for (let i = 1; i < n - 2; i++) {
    if (segmentsIntersect(last, first, vertices[i], vertices[i + 1])) {
      return { ok: false, reason: 'Closing edge would cross an existing boundary' };
    }
  }

  if (polygonArea(vertices) < 10) {
    return { ok: false, reason: 'Polygon area is too small or collinear' };
  }

  return { ok: true, reason: '' };
}

/**
 * Ray-casting point-in-polygon check.
 */
export function pointInPolygon(point, polygon) {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;

    const intersect =
      yi > point.y !== yj > point.y &&
      point.x < ((xj - xi) * (point.y - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function columnLabel(colIndex) {
  return String.fromCharCode(65 + colIndex);
}

/**
 * Returns grid cell coordinates within the courtyard if point is inside.
 */
export function worldToGridCell(point, gridBounds) {
  const col = Math.floor((point.x - gridBounds.startX) / gridBounds.tile);
  const row = Math.floor((point.y - gridBounds.startY) / gridBounds.tile);
  if (col < 0 || col >= gridBounds.cols || row < 0 || row >= gridBounds.rows) {
    return null;
  }
  return { col, row, label: `${columnLabel(col)}${row + 1}` };
}

/**
 * Computes territory cells enclosed by a closed polygon and their outer boundary edges.
 */
export function computeTerritory(polygon, gridBounds) {
  const cellSet = new Set();
  const cells = [];

  if (polygon.length < 3) {
    return { cells, edges: [] };
  }

  for (let r = 0; r < gridBounds.rows; r++) {
    for (let c = 0; c < gridBounds.cols; c++) {
      const center = {
        x: gridBounds.startX + (c + 0.5) * gridBounds.tile,
        y: gridBounds.startY + (r + 0.5) * gridBounds.tile,
      };
      if (pointInPolygon(center, polygon)) {
        const key = `${c},${r}`;
        cellSet.add(key);
        cells.push({ col: c, row: r, key });
      }
    }
  }

  const edges = [];
  const t = gridBounds.tile;
  for (const { col, row } of cells) {
    const x = gridBounds.startX + col * t;
    const y = gridBounds.startY + row * t;
    if (!cellSet.has(`${col},${row - 1}`)) edges.push([x, y, x + t, y]); // top
    if (!cellSet.has(`${col + 1},${row}`)) edges.push([x + t, y, x + t, y + t]); // right
    if (!cellSet.has(`${col},${row + 1}`)) edges.push([x, y + t, x + t, y + t]); // bottom
    if (!cellSet.has(`${col - 1},${row}`)) edges.push([x, y, x, y + t]); // left
  }

  return { cells, edges };
}

/**
 * Simple 2-bone inverse kinematics for the decorative polar planimeter arm.
 */
export function solveTwoBoneIK(root, target, len1, len2, bendDir = 1) {
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const rawDist = Math.hypot(dx, dy) || 0.0001;
  const dist = Math.min(Math.max(rawDist, Math.abs(len1 - len2) + 0.01), len1 + len2 - 0.01);

  const baseAngle = Math.atan2(dy, dx);
  const cosAngle = (len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist);
  const clampedCos = Math.min(1, Math.max(-1, cosAngle));
  const offsetAngle = Math.acos(clampedCos) * bendDir;

  return {
    x: root.x + Math.cos(baseAngle + offsetAngle) * len1,
    y: root.y + Math.sin(baseAngle + offsetAngle) * len1,
  };
}
