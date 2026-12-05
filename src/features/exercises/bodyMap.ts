import type { MuscleId } from '@/data';
import type { Sex } from '@/engine';
import type { BodyBuildId, BodyShapeId } from '@/store/schema';

/**
 * A stylized 2D figure for the muscle map, drawn in a 200 × 450 box with the
 * body centred on x = 100. Left-half shapes are drawn once and mirrored, so
 * both sides always match.
 */
export const BODY_VIEWBOX = '0 0 200 450';

export type BodyShape = {
  d: string;
  /** Drawn on the left and mirrored to the right. */
  mirrored: boolean;
  /** An arm piece: it is moved aside and thickened instead of being scaled with the torso. */
  arm?: true;
};

export type MuscleZone = BodyShape & { muscle: MuscleId };

export type BodySide = 'front' | 'back';

/** The man's head, drawn as an ellipse; the rest of the silhouette are paths. */
export const HEAD = { cx: 100, cy: 31, rx: 17.5, ry: 21 };

/** The silhouette behind the muscle zones. */
export const SILHOUETTE: readonly BodyShape[] = [
  { d: 'M90 44 L110 44 L112 66 L88 66 Z', mirrored: false },
  {
    d: 'M66 68 Q100 60 134 68 Q146 72 150 86 Q152 98 148 108 Q140 130 134 140 Q130 162 131 182 Q136 198 137 214 L63 214 Q64 198 69 182 Q70 162 66 140 Q60 130 52 108 Q48 98 50 86 Q54 72 66 68 Z',
    mirrored: false,
  },
  {
    d: 'M52 84 Q42 92 42 112 Q40 136 44 162 Q46 168 52 168 Q60 166 62 160 Q66 134 66 108 Z',
    mirrored: true,
    arm: true,
  },
  {
    d: 'M44 160 Q34 186 34 214 Q34 228 38 236 L50 236 Q54 222 58 204 Q62 184 61 162 Z',
    mirrored: true,
    arm: true,
  },
  {
    d: 'M37 232 Q33 242 34 254 Q36 266 42 270 Q49 270 51 260 Q52 246 50 234 Z',
    mirrored: true,
    arm: true,
  },
  {
    d: 'M64 200 Q58 230 60 266 Q62 296 68 320 Q72 330 80 332 Q90 332 94 322 Q99 290 99.5 252 L100 210 Z',
    mirrored: true,
  },
  {
    d: 'M68 318 Q60 344 63 374 Q66 398 70 414 L88 414 Q92 392 93 366 Q94 340 93 318 Z',
    mirrored: true,
  },
  { d: 'M69 410 Q62 420 64 428 Q70 434 84 434 Q92 432 91 424 Q90 416 88 410 Z', mirrored: true },
];

const FRONT: readonly MuscleZone[] = [
  { muscle: 'neck', mirrored: true, d: 'M92 47 Q94 57 99 66 L95 67 Q90 60 89.5 50 Z' },
  { muscle: 'traps', mirrored: true, d: 'M89 58 Q80 63 68 69 Q80 71 92 68 Z' },
  {
    muscle: 'shoulders',
    mirrored: true,
    d: 'M67 70 Q53 72 49 86 Q48 100 53 109 Q57 96 63 88 Q68 80 74 74 Z',
  },
  {
    muscle: 'chest',
    mirrored: true,
    d: 'M99 75 L76 74 Q66 80 64 92 Q64 108 72 117 Q84 124 99 118 Z',
  },
  {
    muscle: 'biceps',
    mirrored: true,
    arm: true,
    d: 'M53 111 Q45 124 45 142 Q46 156 51 163 Q58 160 61 148 Q63 130 61 114 Q58 106 53 111 Z',
  },
  {
    muscle: 'forearms',
    mirrored: true,
    arm: true,
    d: 'M45 168 Q37 186 37 208 Q37 222 40 230 L48 230 Q53 214 57 196 Q59 180 57 168 Q52 164 45 168 Z',
  },
  {
    muscle: 'abs',
    mirrored: false,
    d: 'M89 123 Q100 126 111 123 L113 186 Q107 196 100 197 Q93 196 87 186 Z',
  },
  {
    muscle: 'abs',
    mirrored: true,
    d: 'M86 124 Q76 124 71 129 Q70 150 72 168 Q75 184 85 193 Q83 160 86 124 Z',
  },
  {
    muscle: 'quads',
    mirrored: true,
    d: 'M69 214 Q62 238 63 266 Q65 294 72 318 Q80 326 88 322 Q93 302 93 276 Q92 248 86 222 Q78 212 69 214 Z',
  },
  {
    muscle: 'adductors',
    mirrored: true,
    d: 'M88 214 Q98 216 99.5 226 L99 248 Q98 266 95 282 Q94 254 88 214 Z',
  },
  {
    muscle: 'calves',
    mirrored: true,
    d: 'M69 340 Q63 358 65 380 Q68 398 73 406 L80 406 Q86 386 88 362 Q89 346 87 336 Q78 332 69 340 Z',
  },
];

const BACK: readonly MuscleZone[] = [
  {
    muscle: 'traps',
    mirrored: false,
    d: 'M100 46 L91 56 Q80 64 67 70 Q80 76 89 86 Q95 100 100 124 Q105 100 111 86 Q120 76 133 70 Q120 64 109 56 Z',
  },
  {
    muscle: 'shoulders',
    mirrored: true,
    d: 'M66 72 Q53 74 49 87 Q48 100 53 109 Q57 96 64 89 Q70 82 76 76 Z',
  },
  {
    muscle: 'triceps',
    mirrored: true,
    arm: true,
    d: 'M53 111 Q45 124 45 142 Q46 156 51 163 Q58 160 61 148 Q63 130 61 114 Q58 106 53 111 Z',
  },
  {
    muscle: 'forearms',
    mirrored: true,
    arm: true,
    d: 'M45 168 Q37 186 37 208 Q37 222 40 230 L48 230 Q53 214 57 196 Q59 180 57 168 Q52 164 45 168 Z',
  },
  {
    muscle: 'middle_back',
    mirrored: true,
    d: 'M87 89 L93.5 103 L98.5 124 Q91 130 84 127 Q79 114 80 102 Q82 93 87 89 Z',
  },
  {
    muscle: 'lats',
    mirrored: true,
    d: 'M77 79 Q66 90 66 110 Q66 132 72 152 Q78 168 86 174 Q89 156 90 140 Q86 134 81 129 Q76 116 77 102 Q79 91 85 86 Q81 81 77 79 Z',
  },
  {
    muscle: 'lower_back',
    mirrored: false,
    d: 'M93 132 Q100 128 107 132 Q109 160 110 186 Q105 193 100 193 Q95 193 90 186 Q91 160 93 132 Z',
  },
  {
    muscle: 'abductors',
    mirrored: true,
    d: 'M70 186 Q64 196 65 210 Q72 200 84 196 Q78 186 70 186 Z',
  },
  {
    muscle: 'glutes',
    mirrored: true,
    d: 'M66 210 Q62 228 70 242 Q84 252 99.5 244 L99.5 202 Q90 196 80 198 Q70 202 66 210 Z',
  },
  {
    muscle: 'hamstrings',
    mirrored: true,
    d: 'M66 250 Q62 278 66 304 Q72 322 82 324 Q92 318 95 296 Q97 272 96 254 Q84 256 66 250 Z',
  },
  {
    muscle: 'calves',
    mirrored: true,
    d: 'M68 334 Q61 352 64 374 Q69 394 77 402 Q86 394 90 374 Q93 350 89 334 Q78 328 68 334 Z',
  },
];

/** Clickable muscle zones of each view. A muscle can have several zones. */
export const ZONES: Record<BodySide, readonly MuscleZone[]> = { front: FRONT, back: BACK };

/** Anatomy lines drawn over the zones; they are not interactive. */
export const DETAIL_LINES: Record<BodySide, readonly BodyShape[]> = {
  front: [
    { d: 'M100 124 L100 194', mirrored: false },
    { d: 'M89 141 Q100 143 111 141', mirrored: false },
    { d: 'M88 158 Q100 160 112 158', mirrored: false },
    { d: 'M88 174 Q100 176 112 174', mirrored: false },
    { d: 'M78 324 Q84 330 88 324', mirrored: true },
  ],
  back: [{ d: 'M100 128 L100 192', mirrored: false }],
};

/** Muscles that have at least one zone in a view, in drawing order. */
export function musclesOf(side: BodySide): MuscleId[] {
  return [...new Set(ZONES[side].map((zone) => zone.muscle))];
}

type Table = readonly (readonly [y: number, value: number])[];

/** Piecewise linear between the points of a table; flat beyond the first and last. */
function interpolate(table: Table, y: number): number {
  const first = table[0]!;
  if (y <= first[0]) return first[1];
  for (let i = 1; i < table.length; i++) {
    const [y1, v1] = table[i]!;
    if (y <= y1) {
      const [y0, v0] = table[i - 1]!;
      return v0 + ((v1 - v0) * (y - y0)) / (y1 - y0);
    }
  }
  return table[table.length - 1]![1];
}

/**
 * Width factor along the body height of the man: slightly broader chest and
 * shoulders, a narrower waist. Piecewise linear between points.
 */
export const MALE_WIDTH: Table = [
  [0, 1],
  [60, 1],
  [72, 1.04],
  [100, 1.05],
  [130, 1],
  [165, 0.93],
  [195, 0.96],
  [214, 1],
  [450, 1],
];

/**
 * Width factor of the woman: narrower shoulders and waist, wider hips and
 * thighs.
 */
export const FEMALE_WIDTH: Table = [
  [0, 1],
  [44, 0.95],
  [66, 0.9],
  [110, 0.88],
  [150, 0.84],
  [175, 0.8],
  [200, 0.95],
  [225, 1.1],
  [260, 1.08],
  [320, 1.03],
  [450, 1],
];

/** How far the arms are moved sideways along their height, by sex (x of the left arm). */
const ARM_DX: Record<Sex, Table> = {
  male: [
    [80, -3],
    [270, -5],
  ],
  female: [
    [80, 5],
    [260, -1],
  ],
};

const round = (n: number) => Math.round(n * 100) / 100;

/** The axis of the left arm, from the shoulder to the hand: x at y. */
const ARM_AXIS = { x0: 50, y0: 90, x1: 44, y1: 250 };
const armAxisAt = (y: number) =>
  ARM_AXIS.x0 + ((ARM_AXIS.x1 - ARM_AXIS.x0) * (y - ARM_AXIS.y0)) / (ARM_AXIS.y1 - ARM_AXIS.y0);

/** How far the arm follows the torso when the body gets wider, in drawing units per unit of width. */
const ARM_FOLLOW = 40;

export type Factors = { shoulders: number; waist: number; hips: number; thighs: number };

/**
 * The shapes: four factors (shoulders, waist, hips, thighs) relative to the default figure of the
 * sex. Hourglass is the default of the woman, inverted triangle that of the man. They change only
 * the drawing.
 */
export const SHAPE_FACTORS: Record<Sex, Record<BodyShapeId, Factors>> = {
  female: {
    hourglass: { shoulders: 1, waist: 1, hips: 1, thighs: 1 },
    pear: { shoulders: 0.94, waist: 1.03, hips: 1.07, thighs: 1.07 },
    invertedTriangle: { shoulders: 1.08, waist: 1.05, hips: 0.91, thighs: 0.94 },
    rectangle: { shoulders: 1, waist: 1.14, hips: 0.94, thighs: 0.97 },
    apple: { shoulders: 1.02, waist: 1.24, hips: 0.97, thighs: 0.98 },
  },
  male: {
    invertedTriangle: { shoulders: 1, waist: 1, hips: 1, thighs: 1 },
    // Draft values were 0.97 / 0.95 / 1.05 / 1.03 and 0.95 / 1.08 / 1.0 / 1.0: the waist and the
    // shoulder-to-hip balance are pushed a little further so that the two read differently.
    hourglass: { shoulders: 0.98, waist: 0.91, hips: 1.08, thighs: 1.05 },
    pear: { shoulders: 0.92, waist: 1.03, hips: 1.08, thighs: 1.06 },
    rectangle: { shoulders: 0.94, waist: 1.1, hips: 0.98, thighs: 0.98 },
    apple: { shoulders: 0.97, waist: 1.2, hips: 1, thighs: 0.99 },
  },
};

/** The factors as a table along the height of the body: 1 above the shoulders and below the knee. */
function shapeTable({ shoulders: S, waist: V, hips: F, thighs: C }: Factors): Table {
  return [
    [0, 1],
    [60, 1],
    [80, S],
    [115, S],
    [150, (S + V) / 2],
    [175, V],
    [195, (V + F) / 2],
    [220, F],
    [260, C],
    [330, (C + 1) / 2],
    [400, 1],
    [450, 1],
  ];
}

/** The builds: a width table and how much the arms get thicker around their axis. */
export const BUILDS: Record<BodyBuildId, { width: Table; arm: number }> = {
  slim: {
    width: [
      [0, 1],
      [60, 0.97],
      [80, 0.9],
      [150, 0.88],
      [180, 0.87],
      [230, 0.88],
      [330, 0.86],
      [450, 0.9],
    ],
    arm: 0.8,
  },
  athletic: {
    width: [
      [0, 1],
      [450, 1],
    ],
    arm: 1,
  },
  sturdy: {
    width: [
      [0, 1],
      [55, 1.02],
      [80, 1.05],
      [110, 1.07],
      [150, 1.17],
      [185, 1.22],
      [215, 1.13],
      [260, 1.13],
      [330, 1.06],
      [400, 1.04],
      [450, 1],
    ],
    arm: 1.18,
  },
};

export const DEFAULT_SHAPE: Record<Sex, BodyShapeId> = {
  female: 'hourglass',
  male: 'invertedTriangle',
};
export const DEFAULT_BUILD: BodyBuildId = 'athletic';

/** Rewrites the x of every point of a path. The paths use only absolute M, L, Q and Z. */
function mapX(d: string, xOf: (x: number, y: number) => number): string {
  return d.replace(/(-?[\d.]+)[\s,]+(-?[\d.]+)/g, (_, x: string, y: string) => {
    return `${round(xOf(Number(x), Number(y)))} ${y}`;
  });
}

/**
 * Scales a path around the centre line: x' = 100 + (x - 100) * k(y). The
 * default is the table of the woman.
 */
export function warpPath(
  d: string,
  widthOf: (y: number) => number = (y) => interpolate(FEMALE_WIDTH, y),
): string {
  return mapX(d, (x, y) => 100 + (x - 100) * widthOf(y));
}

/** Shoulder-length hair: behind the head from the front, over head and neck from behind. */
const FEMALE_HAIR: BodyShape = {
  d: 'M80 30 Q78 6 100 6 Q122 6 120 30 Q121 48 126 62 Q112 68 108 58 L92 58 Q88 68 74 62 Q79 48 80 30 Z',
  mirrored: false,
};

export type Body = {
  head: { cx: number; cy: number; rx: number; ry: number };
  /** Drawn behind the head (front view) or over head and neck (back view); the woman only. */
  hair: BodyShape | null;
  silhouette: readonly BodyShape[];
  zones: Record<BodySide, readonly MuscleZone[]>;
  lines: Record<BodySide, readonly BodyShape[]>;
};

function buildBody(sex: Sex, shape: BodyShapeId, build: BodyBuildId): Body {
  const female = sex === 'female';
  const sexTable = female ? FEMALE_WIDTH : MALE_WIDTH;
  const shapeFactors = shapeTable(SHAPE_FACTORS[sex][shape]);
  const { width: buildTable, arm: thickness } = BUILDS[build];
  /** Both factors of the look at a height. */
  const lookAt = (y: number) => interpolate(shapeFactors, y) * interpolate(buildTable, y);
  const widthOf = (y: number) => interpolate(sexTable, y) * lookAt(y);
  /**
   * Arms are moved, not scaled with the torso: the point is thickened around the axis of the arm
   * and the whole arm follows the width of the body at its height.
   */
  const armX = (x: number, y: number) => {
    const axis = armAxisAt(y);
    return (
      axis + (x - axis) * thickness + interpolate(ARM_DX[sex], y) - ARM_FOLLOW * (lookAt(y) - 1)
    );
  };
  const draw = <T extends BodyShape>(shape: T): T => ({
    ...shape,
    d: shape.arm ? mapX(shape.d, armX) : warpPath(shape.d, widthOf),
  });
  return {
    head: female ? { cx: 100, cy: 31, rx: 17, ry: 20.5 } : HEAD,
    hair: female ? FEMALE_HAIR : null,
    silhouette: SILHOUETTE.map(draw),
    zones: { front: FRONT.map(draw), back: BACK.map(draw) },
    lines: { front: DETAIL_LINES.front.map(draw), back: DETAIL_LINES.back.map(draw) },
  };
}

const cache = new Map<string, Body>();

/**
 * The figure to draw for a profile: sex, shape and build (the default of the sex and the athletic
 * build when absent). Computed once per combination.
 */
export function bodyFor(sex: Sex | undefined, shape?: BodyShapeId, build?: BodyBuildId): Body {
  const s: Sex = sex === 'female' ? 'female' : 'male';
  const sh = shape ?? DEFAULT_SHAPE[s];
  const bu = build ?? DEFAULT_BUILD;
  const key = `${s}/${sh}/${bu}`;
  let body = cache.get(key);
  if (!body) {
    body = buildBody(s, sh, bu);
    cache.set(key, body);
  }
  return body;
}
