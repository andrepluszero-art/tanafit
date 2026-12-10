/**
 * Static holds (timed isometrics and static stretches) are shown with one
 * photo, "Position", instead of the Start/End pair of a moving exercise.
 * The choice was made by looking at the two photos of each hold.
 *
 * - single: one photo, the first (the two photos are the same position).
 * - singleEnd: one photo, the second (the first is only the set-up, the
 *   second is the position actually held).
 * - otherView: both photos, "Position" and "Other view" (the same position
 *   from a different angle).
 */
export type HoldPhotoMode = 'single' | 'singleEnd' | 'otherView';

export const HOLD_PHOTOS: Readonly<Record<string, HoldPhotoMode>> = {
  // Timed exercises
  Plank: 'singleEnd',
  Knee_Plank: 'singleEnd',
  Side_Bridge: 'singleEnd',
  'Isometric_Neck_Exercise_-_Front_And_Back': 'single',
  'Isometric_Neck_Exercise_-_Sides': 'single',
  // Static stretches
  On_Your_Side_Quad_Stretch: 'singleEnd',
  Seated_Floor_Hamstring_Stretch: 'single',
  Knee_Across_The_Body: 'singleEnd',
  Calf_Stretch_Hands_Against_Wall: 'otherView',
  Elbows_Back: 'singleEnd',
  Shoulder_Stretch: 'singleEnd',
  Triceps_Stretch: 'singleEnd',
  One_Arm_Against_Wall: 'single',
  Middle_Back_Stretch: 'singleEnd',
  Childs_Pose: 'single',
  Overhead_Stretch: 'singleEnd',
  Side_Lying_Groin_Stretch: 'singleEnd',
  Side_Neck_Stretch: 'singleEnd',
};

/** How the photos of an exercise are shown, or undefined for a moving exercise (Start/End). */
export function holdPhotoMode(id: string): HoldPhotoMode | undefined {
  return HOLD_PHOTOS[id];
}

/** The photo frame that shows the held position, for the single-photo modes. */
export function holdFrame(mode: HoldPhotoMode): 0 | 1 {
  return mode === 'singleEnd' ? 1 : 0;
}

/**
 * Exercises with no photo: the photo of the nearest exercise would be wrong, so they only have
 * the written explanation. Screens leave the photo out instead of showing an empty frame.
 */
const WITHOUT_PHOTO: ReadonlySet<string> = new Set(['Towel_Row']);

/** False for an exercise that has no photo (only its explanation). */
export function hasPhoto(id: string): boolean {
  return !WITHOUT_PHOTO.has(id);
}
