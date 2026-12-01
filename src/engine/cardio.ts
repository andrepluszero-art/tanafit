/** Average pace of a cardio session, or null without a distance. */
export function pace(minutes: number, km: number): { minPerKm: string; kmh: number } | null {
  if (!(km > 0) || !(minutes > 0)) return null;
  const seconds = Math.round((minutes * 60) / km);
  const ss = String(seconds % 60).padStart(2, '0');
  return {
    minPerKm: `${Math.floor(seconds / 60)}:${ss}`,
    kmh: Math.round((km * 600) / minutes) / 10,
  };
}
