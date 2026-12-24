export function distance(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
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
