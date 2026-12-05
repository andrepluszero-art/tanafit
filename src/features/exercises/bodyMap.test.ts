import { describe, expect, it } from 'vitest';

import { BODY_BUILDS, BODY_SHAPES } from '@/store/schema';

import { type Body, bodyFor, type BodySide, SHAPE_FACTORS } from './bodyMap';

const SEXES = ['male', 'female'] as const;
const COMBOS = SEXES.flatMap((sex) =>
  BODY_SHAPES.flatMap((shape) => BODY_BUILDS.map((build) => ({ sex, shape, build }))),
);
const label = (c: (typeof COMBOS)[number]) => `${c.sex} ${c.shape} ${c.build}`;

type Point = [number, number];

/** The numbers of a path as points (the paths use only absolute M, L, Q and Z). */
function pointsOf(d: string): Point[] {
  const nums = d.match(/-?[\d.]+/g)!.map(Number);
  const points: Point[] = [];
  for (let i = 0; i < nums.length; i += 2) points.push([nums[i]!, nums[i + 1]!]);
  return points;
}

/** The path as a polygon: quadratic curves are sampled. */
function polygonOf(d: string): Point[] {
  const out: Point[] = [];
  let at: Point = [0, 0];
  for (const part of d.match(/[MLQ][^MLQZ]*/g)!) {
    const pts = pointsOf(part);
    if (part.startsWith('Q')) {
      const [c, p] = pts as [Point, Point];
      for (let t = 0.25; t <= 1; t += 0.25) {
        const u = 1 - t;
        out.push([
          u * u * at[0] + 2 * u * t * c[0] + t * t * p[0],
          u * u * at[1] + 2 * u * t * c[1] + t * t * p[1],
        ]);
      }
      at = p;
    } else {
      at = pts[0]!;
      out.push(at);
    }
  }
  return out;
}

/** Leftmost and rightmost x of a polygon at height y (null when it does not reach y). */
function spanAt(poly: Point[], y: number): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i]!;
    const [x1, y1] = poly[(i + 1) % poly.length]!;
    if ((y0 - y) * (y1 - y) > 0 || y0 === y1) continue;
    const x = x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
    lo = Math.min(lo, x);
    hi = Math.max(hi, x);
  }
  return lo === Infinity ? null : [lo, hi];
}

/** Every shape of a body in one list, with the mirrored copies written out. */
function allShapes(body: Body, side: BodySide) {
  const shapes = [...body.silhouette, ...body.zones[side], ...body.lines[side]];
  if (body.hair) shapes.push(body.hair);
  return shapes;
}

describe('avatars: every sex, shape and build', () => {
  it('covers 2 sexes x 5 shapes x 3 builds', () => {
    expect(COMBOS).toHaveLength(30);
    expect(new Set(COMBOS.map(label)).size).toBe(30);
  });

  it.each(COMBOS)(
    'draws closed shapes with finite numbers inside the box: $sex $shape $build',
    (c) => {
      const body = bodyFor(c.sex, c.shape, c.build);
      for (const side of ['front', 'back'] as const) {
        for (const shape of allShapes(body, side)) {
          const isLine = body.lines[side].includes(shape);
          expect(shape.d, shape.d).toMatch(/^M[\d.\s,LQZ-]+$/);
          // Filled shapes are closed; detail lines are open strokes.
          if (!isLine) {
            expect(shape.d.match(/M/g)).toHaveLength(1);
            expect(shape.d.endsWith('Z')).toBe(true);
          }
          const nums = shape.d.match(/-?[\d.]+/g)!.map(Number);
          expect(nums.length % 2).toBe(0);
          for (const [x, y] of pointsOf(shape.d)) {
            expect(Number.isFinite(x) && Number.isFinite(y), shape.d).toBe(true);
            // Mirrored shapes are inside the box when both the point and its mirror are.
            const xs = shape.mirrored ? [x, 200 - x] : [x];
            for (const px of xs) {
              expect(px).toBeGreaterThanOrEqual(0);
              expect(px).toBeLessThanOrEqual(200);
            }
            expect(y).toBeGreaterThanOrEqual(0);
            expect(y).toBeLessThanOrEqual(450);
          }
        }
      }
      const { cx, cy, rx, ry } = body.head;
      expect([cx, cy, rx, ry].every(Number.isFinite)).toBe(true);
      expect(cx - rx).toBeGreaterThanOrEqual(0);
      expect(cx + rx).toBeLessThanOrEqual(200);
      expect(cy - ry).toBeGreaterThanOrEqual(0);
    },
  );

  it.each(COMBOS)(
    'keeps the arms apart from the body below the armpit: $sex $shape $build',
    (c) => {
      const body = bodyFor(c.sex, c.shape, c.build);
      const arms = body.silhouette.filter((s) => s.arm).map((s) => polygonOf(s.d));
      const torso = polygonOf(body.silhouette[1]!.d);
      expect(arms).toHaveLength(3);
      for (let y = 150; y <= 214; y += 4) {
        const t = spanAt(torso, y)!;
        const edge = Math.max(...arms.map((a) => spanAt(a, y)?.[1] ?? -Infinity));
        expect(edge, `y ${y}`).toBeLessThan(t[0] - 1);
      }
    },
  );

  it.each(COMBOS)('keeps the left and right sides apart: $sex $shape $build', (c) => {
    const body = bodyFor(c.sex, c.shape, c.build);
    for (const side of ['front', 'back'] as const) {
      for (const shape of [...body.silhouette, ...body.zones[side]]) {
        if (!shape.mirrored) continue;
        for (const [x, y] of pointsOf(shape.d)) {
          // A left-hand shape never crosses the centre line by more than a hair.
          expect(x, `${shape.d} y ${y}`).toBeLessThanOrEqual(100.5);
        }
      }
    }
  });

  it('draws a different figure for every shape and every build', () => {
    for (const sex of SEXES) {
      const seen = new Set<string>();
      for (const shape of BODY_SHAPES) {
        for (const build of BODY_BUILDS) {
          seen.add(JSON.stringify(bodyFor(sex, shape, build).silhouette.map((s) => s.d)));
        }
      }
      expect(seen.size, sex).toBe(15);
    }
  });

  it('uses the default figure when shape and build are absent', () => {
    expect(bodyFor('female')).toBe(bodyFor('female', 'hourglass', 'athletic'));
    expect(bodyFor('male')).toBe(bodyFor('male', 'invertedTriangle', 'athletic'));
    expect(bodyFor(undefined)).toBe(bodyFor('male'));
  });

  it('keeps the man hourglass and rectangle apart at the waist and shoulders', () => {
    const waist = (shape: (typeof BODY_SHAPES)[number]) => {
      const torso = polygonOf(bodyFor('male', shape, 'athletic').silhouette[1]!.d);
      const at = (y: number) => {
        const s = spanAt(torso, y)!;
        return s[1] - s[0];
      };
      return { waist: at(175), shoulders: at(100), hips: at(214) };
    };
    const hourglass = waist('hourglass');
    const rectangle = waist('rectangle');
    // The hourglass pinches at the waist, the rectangle does not...
    expect(rectangle.waist - hourglass.waist).toBeGreaterThan(7);
    // ...and has the hips of the man wider than the shoulders' narrowing.
    expect(hourglass.hips / hourglass.waist).toBeGreaterThan(
      rectangle.hips / rectangle.waist + 0.1,
    );
    expect(SHAPE_FACTORS.male.hourglass.waist).toBeLessThan(SHAPE_FACTORS.male.rectangle.waist);
  });
});
