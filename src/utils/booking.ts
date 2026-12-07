export function formatParticipantsSummary(
  adults: number,
  youths: number,
): string {
  const parts: string[] = [];
  if (adults > 0) {
    parts.push(`${adults} ${adults === 1 ? 'Adult' : 'Adults'}`);
  }
  if (youths > 0) {
    parts.push(`${youths} ${youths === 1 ? 'Youth' : 'Youths'}`);
  }
  return parts.join(', ') || '1 Adult';
}
