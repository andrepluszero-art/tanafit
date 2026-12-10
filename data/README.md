# Exercise dataset

`exercises.json` is the catalog TanaFit plans from: 146 home-friendly
exercises, each with two photos (start and end position) in
`public/exercises/<id>/0.webp` and `1.webp`.

The records are curated from
[free-exercise-db](https://github.com/yuhonas/free-exercise-db), which is in
the public domain (Unlicense). Names, instructions, muscles and photos come
from upstream; the planning fields and the Italian translations were added for
TanaFit.

The format is defined and documented in
[`src/data/schema.ts`](../src/data/schema.ts). Validate any change with:

```sh
make data-validate
```

## Fields

| Field                                | Meaning                                                                                                               |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `id`                                 | Stable id. Matches the upstream id and the photo folder name.                                                         |
| `name.en`, `name.it`                 | Display names.                                                                                                        |
| `patterns`                           | Movement patterns: which template slots the exercise can fill.                                                        |
| `equipment`                          | Alternatives. One inner list must be fully owned; `[[]]` means no equipment.                                          |
| `type`                               | `weighted`, `reps` (bodyweight or bands) or `timed` (holds).                                                          |
| `loadMode`                           | Weighted only: `bar`, `ez`, `pair` (one per hand) or `single`.                                                        |
| `baseline`                           | Expected level of an intermediate male: e1RM ÷ body weight (weighted, per hand for `pair`), max reps, or max seconds. |
| `repRange`                           | Optional fixed rep range overriding the goal's range.                                                                 |
| `unilateral`                         | Done one side at a time.                                                                                              |
| `compound`                           | Multi-joint movement.                                                                                                 |
| `primary`, `secondary`               | Muscle ids. Secondary muscles count as half a set.                                                                    |
| `level`                              | `beginner`, `intermediate` or `expert`.                                                                               |
| `implementNames`, `photoImplement`   | Optional: names per implement when a dumbbell or a kettlebell both work, and which one the photos show.               |
| `partner`                            | Optional: `required` (needs another person) or `optional` (only a harder variant does).                               |
| `progression`                        | Optional: `easier` / `harder` neighbour ids of the same movement; always reciprocal.                                  |
| `swapOnly`                           | Optional: offered as a replacement, never picked automatically.                                                       |
| `instructions.en`, `instructions.it` | Technique, step by step. The Italian list mirrors the English one, step for step.                                     |

The order of the records matters: when several exercises fit a slot, the plan
builder prefers the earlier ones. Add new exercises at the end and mark them
`swapOnly` unless they should change existing plans.

## Level-0 exercises written for TanaFit

`Wall_Push-Up`, `Knee_Push-Up`, `Chair_Sit_To_Stand`, `Knee_Plank` and `Towel_Row` have no upstream
record: they were written by hand, and their photos are the ones of the nearest
harder variant (the last instruction line says so). `Towel_Row` has no photo at all (the
nearest one shows a different exercise): only the explanation; see `hasPhoto`. Their `baseline` values are
estimates, comparable to the harder sibling of their chain.
