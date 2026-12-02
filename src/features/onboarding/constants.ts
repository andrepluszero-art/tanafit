export const SAFETY_QUESTIONS = [
  'chestPain',
  'fainting',
  'heart',
  'medicines',
  'joints',
  'pregnancy',
  'doctor',
] as const;

export const TESTS = ['push', 'chair', 'bridge', 'plank'] as const;
export type TestKind = (typeof TESTS)[number];
