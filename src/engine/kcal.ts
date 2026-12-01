export type CardioActivity = 'run' | 'bike' | 'treadmill';
export type Intensity = 'light' | 'moderate' | 'vigorous';

// Valori e codici dal Compendium of Physical Activities 2024 (pacompendium.com), non modificati.
export const MET: {
  strength: Record<Intensity, number>;
  cardio: Record<CardioActivity, Record<Intensity, number>>;
} = {
  strength: {
    light: 3.5, // 02054 resistance training, multiple exercises, 8-15 reps
    moderate: 5.0, // 02052 resistance training, squats, deadlift
    vigorous: 6.0, // 02050 resistance, vigorous effort
  },
  cardio: {
    run: {
      light: 6.5, // 12028 running 4 to 4.2 mph
      moderate: 8.5, // 12030 running 5.0 to 5.2 mph
      vigorous: 10.5, // 12060 running 6.7 mph
    },
    bike: {
      light: 4.0, // 01214 stationary 50 watts, light effort
      moderate: 6.8, // 01224 stationary 101-125 watts
      vigorous: 8.0, // 01228 stationary 126-150 watts
    },
    treadmill: {
      light: 3.8, // 17355 walking, treadmill, 3.0 to 3.4 mph
      moderate: 5.8, // 17361 walking, treadmill, 4.0 to 4.4 mph
      vigorous: 8.5, // 12030 running 5.0 to 5.2 mph (nessun codice "corsa su tapis roulant" a ritmo normale)
    },
  },
};

export function intensityFromRpe(rpe: number): Intensity {
  if (rpe <= 4) return 'light';
  return rpe <= 7 ? 'moderate' : 'vigorous';
}

export function estimateKcal(met: number, kg: number | null, minutes: number): number | null {
  if (kg === null || !(kg > 0) || !(minutes > 0)) return null;
  return Math.round((met * kg * minutes) / 60);
}
