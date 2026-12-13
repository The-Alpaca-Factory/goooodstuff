export function splitPeople(
  people: number,
  initialAdults: number,
  initialYouth: number,
): { adults: number; youths: number } {
  const youths = Math.min(
    initialYouth,
    initialAdults > 0 ? Math.max(0, people - 1) : people,
  );
  return { adults: people - youths, youths };
}
