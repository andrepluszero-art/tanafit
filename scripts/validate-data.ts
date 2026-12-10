/**
 * Validates data/exercises.json against the schema and checks that every
 * exercise has its photos. Run with `make data-validate`.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { hasPhoto } from '../src/data/holdPhotos.ts';
import {
  ExerciseListSchema,
  PATTERN_IDS,
  PHOTO_FRAMES,
  StretchSchema,
} from '../src/data/schema.ts';

const root = join(import.meta.dirname, '..');
const datasetPath = join(root, 'data', 'exercises.json');
const photosDir = join(root, 'public', 'exercises');

const errors: string[] = [];

const raw: unknown = JSON.parse(readFileSync(datasetPath, 'utf8'));
const result = ExerciseListSchema.safeParse(raw);

if (!result.success) {
  const list: unknown[] = Array.isArray(raw) ? raw : [];
  const idAt = (index: number): string => {
    const record = list[index];
    const id = typeof record === 'object' && record !== null && 'id' in record ? record.id : null;
    return typeof id === 'string' ? id : `#${index}`;
  };
  for (const issue of result.error.issues) {
    const [index, ...rest] = issue.path;
    const id = typeof index === 'number' ? idAt(index) : 'dataset';
    errors.push(`${id}: ${rest.join('.') || '(record)'}: ${issue.message}`);
  }
} else {
  const exercises = result.data;
  // Warm-up and cool-down exercises (spec v2 §7.5): their own file, photos in the same folder.
  const stretchesRaw: unknown = JSON.parse(
    readFileSync(join(root, 'data', 'stretches.json'), 'utf8'),
  );
  const stretches = Array.isArray(stretchesRaw) ? stretchesRaw : [];
  const stretchIds = new Set<string>();
  stretches.forEach((record: unknown, index) => {
    const parsed = StretchSchema.safeParse(record);
    if (!parsed.success) {
      errors.push(`stretches #${index}: ${parsed.error.issues.map((i) => i.message).join('; ')}`);
      return;
    }
    const s = parsed.data;
    if (stretchIds.has(s.id) || exercises.some((e) => e.id === s.id))
      errors.push(`stretches: ${s.id}: duplicate id`);
    stretchIds.add(s.id);
    if (s.instructions.it.length !== s.instructions.en.length)
      errors.push(`stretches: ${s.id}: Italian steps do not mirror the English ones`);
  });
  const ids = new Set([...exercises.map((e) => e.id), ...stretchIds]);

  for (const exercise of [...exercises, ...[...stretchIds].map((id) => ({ id }))]) {
    if (!hasPhoto(exercise.id)) continue;
    for (let frame = 0; frame < PHOTO_FRAMES; frame++) {
      const file = join(photosDir, exercise.id, `${frame}.webp`);
      if (!existsSync(file)) {
        errors.push(`${exercise.id}: missing photo public/exercises/${exercise.id}/${frame}.webp`);
      }
    }
  }

  if (existsSync(photosDir)) {
    for (const entry of readdirSync(photosDir, { withFileTypes: true })) {
      if (entry.isDirectory() && !ids.has(entry.name)) {
        errors.push(`${entry.name}: photo folder has no matching exercise in the dataset`);
      }
    }
  }

  // Spoken explanations (spec v2 §7.4): only known exercises, short, and one for every exercise
  // the engine can pick (not swap-only, or part of a progression chain).
  const cuesPath = join(root, 'src', 'data', 'voiceCues.json');
  const cues = JSON.parse(readFileSync(cuesPath, 'utf8')) as Record<string, unknown>;
  for (const [id, text] of Object.entries(cues)) {
    if (!ids.has(id)) errors.push(`voiceCues: ${id}: no such exercise`);
    if (typeof text !== 'string' || text.trim() === '') errors.push(`voiceCues: ${id}: empty text`);
    else if (text.split(/\s+/).length > 40) errors.push(`voiceCues: ${id}: more than 40 words`);
  }
  const inChain = new Set(
    exercises.flatMap((e) =>
      e.progression ? [e.id, ...Object.values(e.progression).filter((v) => v !== undefined)] : [],
    ),
  );
  // A swap-only exercise is still picked when nothing else of its pattern fits the equipment: so
  // one that is the only choice for some set of its equipment needs a cue too. (Which other
  // exercises a plan can end on also depends on the session, so the profile tests check the plans.)
  const onlyChoice = (e: (typeof exercises)[number]): boolean =>
    e.equipment.some(
      (owned) =>
        !exercises.some(
          (other) =>
            !other.swapOnly &&
            other.patterns.some((p) => e.patterns.includes(p)) &&
            other.equipment.some((needed) => needed.every((item) => owned.includes(item))),
        ),
    );
  for (const e of exercises)
    if ((!e.swapOnly || inChain.has(e.id) || onlyChoice(e)) && !(e.id in cues))
      errors.push(`voiceCues: ${e.id}: missing spoken explanation`);
  for (const id of stretchIds)
    if (!(id in cues)) errors.push(`voiceCues: ${id}: missing spoken explanation`);

  if (errors.length === 0) {
    console.log(`✓ ${exercises.length} exercises and ${stretchIds.size} stretches are valid, all photos present
`);
    for (const pattern of PATTERN_IDS) {
      const count = exercises.filter((e) => e.patterns.includes(pattern)).length;
      console.log(`  ${pattern.padEnd(16)} ${String(count).padStart(3)}`);
    }
  }
}

if (errors.length > 0) {
  console.error(`✗ data/exercises.json has ${errors.length} problem(s):\n`);
  for (const message of errors) console.error(`  - ${message}`);
  process.exit(1);
}
