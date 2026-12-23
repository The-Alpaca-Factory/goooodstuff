// The levels a Host picks from; keep in step with SKILL_LEVELS in listingForm.ts.
const LEVELS = ['Beginner friendly', 'All levels', 'Intermediate'] as const;

export function isSkillLevel(value: string): value is (typeof LEVELS)[number] {
  return (LEVELS as readonly string[]).includes(value);
}
