const SAFETY_QUESTIONS = [
  'chestPain',
  'fainting',
  'heart',
  'medicines',
  'joints',
  'pregnancy',
  'doctor',
] as const;

/** The safety questions to ask: the pregnancy one only to women. */
export function safetyQuestions(sex: 'male' | 'female'): readonly SafetyQuestion[] {
  return SAFETY_QUESTIONS.filter((q) => q !== 'pregnancy' || sex === 'female');
}
export type SafetyQuestion = (typeof SAFETY_QUESTIONS)[number];

export const TESTS = ['push', 'pull', 'chair', 'bridge', 'plank'] as const;
export type TestKind = (typeof TESTS)[number];

/** The tests to do: the pull-up one only with a pull-up bar. */
export function testSteps(hasBar: boolean): readonly TestKind[] {
  return TESTS.filter((kind) => kind !== 'pull' || hasBar);
}
