# Training science

This document explains what Homebody calculates and where the numbers come
from. Every rule described here is implemented in [`src/engine/`](../src/engine)
and pinned by tests.

Homebody is a planning aid, not a coach and not medical advice. The models are
deliberately simple, transparent and conservative: they give a sensible
starting point and then follow what you actually do.

## 1. Building the plan

### 1.1 Split

The number of training days per week selects the split.

| Days | Split                          | Rotation                         |
| ---- | ------------------------------ | -------------------------------- |
| 1    | Full body                      | A                                |
| 2    | Full body                      | A · B                            |
| 3    | Full body                      | A · B · C                        |
| 4    | Upper / lower                  | UA · LA · UB · LB                |
| 5    | Upper / lower + full body      | UA · LA · FC · UB · LB           |
| 6    | Push / pull / legs             | PA · QA · GA · PB · QB · GB      |
| 7    | Push / pull / legs + full body | PA · QA · GA · PB · QB · GB · FC |

With up to three days every muscle is trained each session, which is the most
effective use of a low frequency. From four days on the work is spread so that
each muscle still gets trained about twice a week while having at least 48
hours to recover.

### 1.2 Templates and slots

A session template is an ordered list of **movement-pattern slots**, most
important first. Full body A, for example, is

```
squat → horizontal push → horizontal pull → hinge → vertical push → core → biceps → calves
```

Each slot is filled with one exercise from the dataset:

1. Take every exercise that has the slot's pattern and can be done with the
   equipment you own. Weighted exercises come before bodyweight ones, because
   they can be loaded precisely.
2. If you chose a replacement for this slot, use it (as long as it is still
   doable and not excluded).
3. Otherwise take the three best candidates of the best kind and rotate
   between them by template variant, so that A, B and C days do not repeat the
   same exercise for the same pattern.
4. An exercise is never used twice in one session, and excluded exercises are
   never used at all.
5. If nothing fits, the slot falls back to a related pattern
   (vertical pull → horizontal pull, chest fly → horizontal push, rear delts →
   delts) or is dropped.

Exercises marked `swapOnly` in the dataset are offered as replacements but are
only picked automatically when nothing else fits.

### 1.3 Fitting the session into your time

The estimated duration of a session is

```
5 min warm-up
+ for each exercise:
    sets × set time + (sets − 1) × rest + 1 min to set up
+ 2 min of ramp-up sets before the first heavy compound exercise
```

where the set time is `reps × 3.5 s + 8 s` (doubled for one-sided exercises,
and `0.8 × longest hold + 8 s` for timed holds), and the rest depends on the
goal:

| Goal        | Compound reps  | Isolation reps | Rest compound | Rest isolation |
| ----------- | -------------- | -------------- | ------------- | -------------- |
| Hypertrophy | 6–10 (aim 8)   | 10–15 (aim 12) | 1:45          | 1:10           |
| Strength    | 4–6 (aim 5)    | 8–12 (aim 10)  | 2:30          | 1:30           |
| Endurance   | 10–15 (aim 12) | 12–20 (aim 15) | 1:00          | 0:45           |

The session is then assembled greedily:

1. Add exercises in slot order with **two sets** each while they fit the
   budget, up to about one exercise per 7.5 minutes (never fewer than 3 or
   more than 8).
2. With the time that is left, raise exercises to **three sets**, compound
   movements first.
3. If there is still time, raise compound movements to **four sets** (not for
   the endurance goal, where shorter rests already make sessions dense).

### 1.4 The four-week block

Effort is prescribed as **reps in reserve (RIR)**: how many more repetitions
you could have done at the end of a set.

| Week | Phase        | RIR | Notes                                               |
| ---- | ------------ | --- | --------------------------------------------------- |
| 1    | Introduction | 3   | Learn the movements, leave plenty in the tank.      |
| 2    | Working      | 2   |                                                     |
| 3    | Peak         | 1   | Hardest week of the block.                          |
| 4    | Deload       | 4   | One set fewer per exercise, about 90 % of the load. |

Fatigue accumulates over the three hard weeks; the deload lets joints and the
nervous system recover so the next block can start from a higher level. The
deload can be switched off, in which case week 4 repeats week 3. Longer plans
simply repeat the block.

A session keeps the date it was originally planned for as its identity. When
you do a missed session later, the rest of the plan shifts forward by the same
number of days, and the order and progression stay intact.

## 2. Calculating loads

### 2.1 Estimated one-rep max with reps in reserve

Strength is tracked as an **estimated one-rep max (e1RM)**: the heaviest
weight you could lift once with good form. It is never tested; it is derived
from ordinary sets with the Epley formula, extended with reps in reserve:

```
e1RM = weight × (1 + (reps + RIR) / 30)
```

A set of 10 reps at 20 kg with 2 reps left in the tank counts like a set of 12
to failure: `20 × (1 + 12 / 30) = 28 kg`. For exercises with a dumbbell in
each hand the e1RM is per hand.

Bodyweight exercises use **max reps**, and timed holds use the **longest
hold**, in the same role. The app calls all three the _capacity_ of an
exercise.

### 2.2 Starting point

Before anything is logged, the capacity is estimated from the profile:

```
weighted:    ratio × body weight × level × sex × age
bodyweight:  max reps (or seconds) × level × sex × age
```

- **ratio** is stored per exercise: the e1RM of an intermediate man divided by
  his body weight (0.45 for a goblet squat, 0.38 per hand for a dumbbell bench
  press, ...). Body weight is the value logged at the plan start.
- **level:** beginner 0.55, intermediate 1.0, advanced 1.35 for weights;
  0.5, 1.0, 1.5 for reps and holds.
- **sex:** for women 0.55 (upper body) and 0.72 (lower body) for weights;
  0.6 and 0.9 for reps and holds.
- **age:** 1.0 up to 40, then 0.8 % less per year, never below 0.7.

These are population averages and only a first guess. One edited set replaces
them with your own numbers.

### 2.3 Choosing the weight

Given the e1RM, the prescribed RIR and the rep range of the goal, every weight
you own is scored by the reps it allows:

```
reps(weight) = round(30 × (e1RM / weight − 1) − RIR)

score = |reps − target|                        inside the rep range
score = 10 + (reps − max)                      above the range
```

A weight that allows fewer than `min` reps is never chosen (v2). The lowest
score wins and ties go to the heavier weight. Reps are never prescribed above
`max`: a weight that is too light is held at the maximum.

When no weight lands inside the range, the app says why or acts:

| Situation                                       | What happens                                                                                   |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Even the lightest weight allows less than `min` | An easier variant, else another exercise of the zone, else it is removed; the session says so. |
| The heaviest weight gives too many reps         | Reps held at `max`; slow the lowering phase down to three seconds.                             |
| A bodyweight exercise is easier than `max`      | Reps held at `max`; "it is easy by now", a harder variation comes with the next level.         |

Bodyweight exercises are prescribed at `max reps − RIR`, between `min` (on the
easiest variant of the chain) and `max`; timed holds at
`longest hold × (1 − 0.08 × RIR)` rounded to five seconds, at least 15 s on the
easiest variant.

### 2.4 Progression

> Superseded in v2: nothing grows automatically any more (see section 5,
> "Livelli, soglie e progressione nella v2"). The table below describes v1.

The capacity is expected to grow every week:

| Level        | Weighted (e1RM) | Reps and holds |
| ------------ | --------------- | -------------- |
| Beginner     | +3 %            | +6 %           |
| Intermediate | +1.5 %          | +3.5 %         |
| Advanced     | +0.75 %         | +2 %           |

Together with the falling RIR of the block this produces a classic overload
pattern: similar weights for more reps, then a step up in weight.

In a **deload week** weighted exercises use 90 % of the e1RM at RIR 4,
bodyweight exercises `(max reps − 4) × 0.8` and holds 85 % of the usual time.

### 2.5 Following what you actually do

The plan is recalculated from your results, never the other way round.

- **Edits.** When you change the weight or the reps of an exercise, its
  capacity is re-anchored to that set and every later session is recalculated
  from it.
- **Ratings.** After an exercise you can say how it went. The rating adjusts
  the reps in reserve that were actually left:

  | Rating     | Meaning                   | RIR change |
  | ---------- | ------------------------- | ---------- |
  | Easy       | Could have done 3 or more | +2         |
  | As planned | Effort was as prescribed  | 0          |
  | Hard       | At the limit              | −1         |
  | Failed     | Did not complete the reps | −2         |

- **Load scale.** A global multiplier (40–130 %) scales every calculated e1RM
  before the weight is chosen. Your own edits are never scaled.
- **Next block.** Each capacity is projected to the end of the block and
  carried into the next one, which starts on the following Monday. The load
  scale is baked into the carried values and reset to 100 %.

### 2.6 Warm-up sets and plates

The first heavy compound exercise of a session gets two ramp-up sets: 8 reps
at about 50 % and 3 reps at about 75 % of the working weight, rounded down to
weights you own. For barbell exercises the app shows which plates go on each
side, using standard plates from 25 kg down to 0.5 kg.

## 3. Weekly volume and the muscle map

### 3.1 Counting sets

Training volume is counted in **hard sets per muscle per week**. A set counts
in full for the primary muscles of an exercise and as half a set for its
secondary muscles: three sets of goblet squats are 3 sets for the quads and
1.5 each for the glutes, hamstrings and calves.

- **Planned volume** is taken from the first week of the plan (a regular,
  non-deload week).
- **Performed volume** is taken from the sets you ticked off, over the last
  7 days, the last 30 days (as a weekly average) or all time (averaged over
  the span since your first session, at least one week).

### 3.2 Volume landmarks

Each goal has a weekly range that is considered optimal for a large muscle:

| Goal        | Sets per week |
| ----------- | ------------- |
| Hypertrophy | 10–20         |
| Strength    | 8–15          |
| Endurance   | 10–20         |

Small muscles get enough indirect work from compound movements, so their
range is scaled down: calves × 0.8, traps and lower back × 0.6, forearms,
adductors and abductors × 0.5, neck × 0.4.

The muscle map colours every muscle by where its weekly volume falls:

| Tier | Volume                    | Meaning            |
| ---- | ------------------------- | ------------------ |
| 0    | none                      | Not trained        |
| 1    | below half of the minimum | Very low           |
| 2    | below the minimum         | Below optimal      |
| 3    | within the range          | Optimal            |
| 4    | above the maximum         | More than you need |

### 3.3 Recovery

A muscle that was trained as a primary mover less than 48 hours ago is marked
as still recovering.

## 4. Body metrics

### 4.1 Body fat

Body fat is estimated with the **US Navy circumference method**, from
measurements in centimetres:

```
men:    495 / (1.0324 − 0.19077 × log10(waist − neck) + 0.15456 × log10(height)) − 450
women:  495 / (1.29579 − 0.35004 × log10(waist + hips − neck) + 0.221 × log10(height)) − 450
```

The method is accurate to about ±3–4 percentage points, which is enough to
follow a trend. Results outside 2–60 % are discarded as measurement errors.

### 4.2 Body mass index

`BMI = weight (kg) / height (m)²`, with the WHO categories for adults: below
18.5 underweight, 18.5–25 normal, 25–30 overweight, 30 and above obese. BMI
does not distinguish muscle from fat, so for people who train it is a rough
indicator at best.

## 5. Differenze v2 (fase 1)

Changes to plan building introduced by the per-zone levels (Task 1.3). Every
threshold and factor below is an estimate (stima, spec v2 §6.3), only inspired
by ACSM tables (push-ups) and Rikli & Jones (chair stand); none is a quoted
norm.

- Partner-required exercises (`partner: 'required'`) are never planned: phase 1
  is solo. This removes `Hyperextensions_With_No_Hyperextension_Bench`.
- Zone level 0-1: only `beginner` exercises, bodyweight before weighted, and the
  level chain variant for the slot (wall or knee push-up, chair stand, knee
  plank, towel row). At most 5 exercises per session (estimate); 1-2 sets at
  level 0, 2 sets at level 1. Level 2-3 keep the v1 order and volume.
- Under 14 years old no weighted exercise is planned and every zone is capped at level 1.
- The plan needs the age and a clear safety answer; otherwise it has no sessions.
- Starting capacity of a bodyweight exercise comes from the initial test along
  its progression chain (x0.6 per step harder, x1.5 per step easier, estimate).

Golden fixtures (`plan`, `loads`, `volume`) were regenerated on 2026-12-02 from
the engine for these scenarios, whose differences are explained by the rules
above: "one day, 20 minutes, beginner woman, no equipment", "bands only,
beginner, 40 minutes", "heavy advanced man with dumbbells too heavy to start"
(these three are now level 1), "no body weight log, EZ bar and bench" and
"exercise ball, medicine ball and dip bars, endurance" (the hyperextension
exercise is excluded).

### Progression, prudent loads and minors (Task 1.4)

Sources: ACSM Position Stand "Progression models in resistance training for
healthy adults" (2009): +2-10 % of the load per step. NSCA, Essentials of
Strength Training and Conditioning: the "2 per 2" rule. Faigenbaum & Myer
(2010) for under-18s. Numbers marked (stima) have no source (spec v2 §6.4-6.7).

- No automatic growth at any level: `weeklyGain` and `weeklyGainReps` are gone,
  `legacyLevel` too. A capacity only changes from what the user really did.
  Without a test result every exercise starts from the beginner formula
  (strength 0.55, endurance 0.5), for everybody: more cautious than v1.
- `pickLoad` never prescribes more reps than `range.max`: a weight that is too
  light is held at the maximum with the note `notEnoughWeight` (the heaviest
  available weight is used; "10 kg x 17" can no longer happen). If even the
  lightest weight allows fewer than `range.min`, `pickLoad` answers
  `useEasierVariant` and `computeLoads` replaces the exercise by its
  `progression.easier`, else by a bodyweight exercise of the same pattern that
  the equipment, the exclusions and the partner rules allow; since the
  min/max task (below) if there is none it picks another exercise of the zone,
  else it removes the exercise (`LoadedSession.notices`).
- First appearance of a weighted exercise (capacity still on the baseline: no
  edit and no carried capacity): lightest available weight, `range.min` reps.
  For 14-17 year olds the note `techniqueFirst` is added.
- "2 per 2" (3 per 3 for 14-17, stima): an edit that raises the capacity is
  accepted only if in the last 2 (3) occurrences of that exercise the last set
  beat the plan by 2 reps or more; otherwise the capacity stays. A lower result
  is always accepted. An "easy" rating alone changes nothing. The accepted rise
  is capped at +10 % (weighted), +1 rep or +5 s (stima). With fixed dumbbells
  this gives reps up to the maximum first, then the next dumbbell at the minimum.
- 14-17 years old: weighted exercises never have `range.min` under 8 (min and
  target raised, max kept or raised to 8, stima). Under 14: no weighted exercise.
- Level up (`levelUp`, stima): a zone goes up by one level (max 3, max 1 under 14) when its hardest exercise for the current level (chain exercise at levels
  0-1; hardest owned exercises from level 2) was done at least at `range.min` in
  the last 2 sessions. It runs when a session is recorded.

Golden fixtures: only `loads.golden.json` changed (`plan` and `volume` did not:
none of the scenarios is under 18 and substitutions happen in the loads).
Regenerated from the engine on 2026-12-02 (Task 1.4), reasons by scenario
(R1 no growth, R2 easier variant, R3 first appearance, R4 "2 per 2"):

- "default sample profile", "two days, 30 minutes, strength, dumbbells only",
  "swaps and excluded exercises", "shifted sessions", "four days with a 20
  minute budget", "ignored swaps ...", "three days starting mid-week",
  "exercise ball, medicine ball and dip bars, endurance": R1 + R3 (every weighted
  exercise at the lightest dumbbell and `range.min`, baselines from the beginner
  formula, bodyweight capacities flat over the weeks).
- "dumbbells and kettlebells together, five days", "five days, 75 minutes,
  endurance, kettlebells, ...": R1 + R3, and R2 (substituted exercises where the
  lightest kettlebell or dumbbell was too heavy).
- "four days, 60 minutes, advanced man aged 52, full gym", "six days, 90
  minutes ...", "seven days, 120 minutes, strength, barbell ...", "no body weight
  log, EZ bar and bench": R1 + R3, and R2 (a few isolation exercises with the bar
  as lightest weight keep it with `useEasierVariant`: no bodyweight alternative
  for their pattern).
- "one day, 20 minutes, beginner woman, no equipment", "bands only, beginner, 40
  minutes": R1 only (bodyweight and timed capacities no longer grow; no weighted
  exercise, so no capacity value changes).
- "heavy advanced man with dumbbells too heavy to start": R1 + R2 (12 kg is the
  lightest weight and too heavy: `useEasierVariant`, kept as no easier option
  exists for those isolation exercises).
- "woman aged 45 with very light dumbbells": R1 + R3, one isolation exercise
  with `useEasierVariant`.
- "manual edits and ratings", "twelve weeks with deloads", "load scale 130 % with
  edits that must not be scaled", "load scale 80 % with carried capacities":
  R1 + R3 + R4 (edits above the baseline are kept on hold, "easy" alone changes
  nothing, edits below it re-anchor at once; where that lowered the capacity
  below what the lightest weight needs, the exercise is replaced, R2). Carried
  capacities are kept flat and the scale still applies to them.
- "no training days": unchanged.

### Minimum, maximum and too-heavy weights (engine fix after Task 1.9)

Approved by Andrea. The rules are summarised in Italian below ("Minimo e
massimo delle ripetizioni", "Peso più leggero troppo pesante").

- Bodyweight `reps`: never above `range.max` (as for weighted). The old v1 test
  that expected `Bodyweight_Squat` at 40 reps with `tooManyReps` was rewritten:
  40 reps are far over the range of every goal (max 6-20), and a stronger person
  now gets more by levelling up. `tooManyReps` (more than 25 reps) became
  `tooEasy`, shown whenever the cap holds the reps back; `bigStep` is gone
  because `pickLoad` no longer picks a weight below `range.min`.
- "+1 rep" after "Easy" is capped at `range.max`. The 2-per-2 rise is applied to
  the capacity only; the prescription is capped anyway.
- On the easiest variant of a chain (no `progression.easier` in the data) the
  prescription is never below `range.min` (timed: `TIMED_MIN_SECONDS`, 15 s).
- Weighted, lightest weight below `range.min`: easier variant, else another
  exercise of the same zone that is feasible (same rules as the plan: equipment,
  age, level, not excluded, not already in the session), else removed.
  `LoadedSession.notices` carries `replaced`/`dropped` with the lightest weight.

Golden fixtures: only `loads.golden.json` changed (regenerated with the engine on
2026-12-02, same layout as before; `plan` and `volume` are unchanged). By
scenario:

- Unchanged: "two days, 30 minutes, strength, dumbbells only", "no training
  days", "four days with a 20 minute budget".
- Only a bodyweight exercise raised to `range.min` or a hold raised to 15 s
  (`Butt_Lift_Bridge` 7 to 10, `Towel_Row` 10 s to 15 s, ...): "default sample
  profile", "shifted sessions", "ignored swaps ...", "three days starting
  mid-week", "twelve weeks with deloads", "load scale 80 % / 130 %", "manual
  edits and ratings", "dumbbells and kettlebells together, five days".
- Many bodyweight and band exercises raised to `range.min` (endurance, min 10-12):
  "five days, 75 minutes, endurance, ...", "exercise ball, medicine ball and dip
  bars, endurance", "swaps and excluded exercises", "bands only, beginner, 40
  minutes", "one day, 20 minutes, beginner woman" (also `Bodyweight_Squat` held at
  `range.max` with `tooEasy`).
- A weighted exercise with 1 rep and `useEasierVariant` is now replaced: "four
  days, 60 minutes, advanced man aged 52" and "six days, 90 minutes ..."
  (`Barbell_Curl` replaced by an EZ-bar or dumbbell curl), "no body weight log, EZ
  bar and bench" (`Lying_Triceps_Press` replaced), "woman aged 45 with very light
  dumbbells" (`Side_Lateral_Raise` replaced by the upright row), "heavy advanced
  man with dumbbells too heavy to start" (deadlift, press and lateral raise
  replaced). The "seven days, 120 minutes" scenario also changes the same way.
  Capacities of the replacing exercises appear in the files.

### Feedback per set and at the end of the session (Task 1.5)

No source gives these thresholds: every number marked (stima) is an estimate of
spec v2 §7.2. The per-set input is the reps or seconds really done (0 to
min(60, 2 x planned)); the star rating of v1 is gone from the interface.

- During the session: a set at or below 80 % of the plan (stima) lowers the next
  sets to what was done (timed: rounded down to 5 s). 9 of 10 does not, 8 of 10,
  4 of 5 and 24 s of 30 do. 0 is a failed set.
- After the session, from the reps really done: the reps of the last set done
  feed the existing re-anchoring of the capacity (down always, up only with
  "2 per 2"). Every set 2 reps or more over the plan is read as "easy".
- Automatic rule (stima): 2 sessions in a row with at least half of the
  exercises at or below 80 % of the plan: the next session has one set fewer per
  exercise (minimum 1).
- End question "Easy / OK / Hard" (stima, applied to the next session actually
  done: a skipped session does not use it up):
  - Hard: one set fewer per exercise (minimum 1), -20 % reps or seconds where
    there is already a single set, and no load increase in that session.
  - OK: nothing beyond the effect of the real reps.
  - Easy: no load increase; bodyweight exercises only get at most +1 rep (+5 s if
    timed). Weights follow only "2 per 2" on the real reps.
  - No load increase also means the session that was rated Hard or Easy does not
    raise the capacity for the next one.
  - If several rules apply, Hard wins over the automatic rule, which wins over
    Easy; a set is never taken off twice.
- Golden fixtures: unchanged (the scenarios have no finished sessions or
  feedback).

### Livelli, soglie e progressione nella v2 (riepilogo della fase 1)

Questa sezione riassume le regole della fase 1 in italiano semplice. Dove un
numero non ha una fonte è una **stima** (spec v2 §6): ispirata alle fonti, ma
più prudente, non una norma citata.

**Livelli per zona**

- Ogni zona del corpo ha un livello suo: spinta, tirata, gambe, catena
  posteriore, tronco. Livelli: 0 Facilitato, 1 Principiante, 2 Intermedio,
  3 Avanzato.
- Il livello di partenza viene dal test iniziale. Il test dà al massimo il
  livello 2. Il 3 arriva solo con la progressione reale.
- Una prova saltata vale livello 0 per quella zona. La tirata non ha una prova:
  prende il livello della spinta meno uno (minimo 0).
- Soglie (tutte stime): piegamenti ispirati alle tabelle ACSM per sesso; alzate
  dalla sedia in 30 secondi ispirate agli intervalli "normali" di Rikli & Jones
  (valgono per 60-64 anni, da riscontrare); ponte e plank senza fonte. I valori
  esatti sono in `src/engine/fitnessTest.ts`.
- Una zona sale di un livello quando l'esercizio più difficile del suo livello
  è stato fatto almeno al minimo del range per 2 sessioni di fila (3 tra 14 e 17
  anni). Contano solo le sessioni dopo l'ultimo cambio di livello.
- Volume (ACSM 2009, principianti: 1-3 serie da 8-12 ripetizioni): livello 0 da
  1 a 2 serie, livello 1 due serie, dal livello 2 come nella v1. Con una zona a
  livello 0-1 al massimo 5 esercizi per sessione (stima).

**Nessuna crescita automatica**

- Carico, ripetizioni e secondi non crescono più da soli ogni settimana. Si
  progredisce solo da ciò che hai fatto davvero.
- Regola "2 per 2" (NSCA): si sale quando nell'ultima serie fai almeno 2
  ripetizioni in più del previsto, per 2 sessioni di fila. L'aumento è al
  massimo +10 % (ACSM 2009), arrotondato al manubrio che hai.
- Corpo libero: +1 ripetizione (o +5 secondi) alla volta.
- Con manubri fissi salgono prima le ripetizioni fino al massimo del range, poi
  si passa al manubrio successivo ripartendo dal minimo.
- La prima volta che compare un esercizio coi pesi si parte dal manubrio più
  leggero e dal minimo del range.

**Minimo e massimo delle ripetizioni**

- Mai più ripetizioni del massimo del range, con i pesi come a corpo libero. Un
  corpo libero che per te è diventato facile resta al massimo del range con
  l'avviso "Ormai è facile"; per fare di più si sale di livello (variante più
  difficile), non di ripetizioni. Anche il "+1 ripetizione" dopo "Facile" e la
  progressione "2 per 2" si fermano al massimo del range.
- Mai meno del minimo del range sulla variante più facile della catena (nessuna
  variante più facile nei dati): se la stima darebbe meno, si prescrive il
  minimo (le tenute: 15 secondi). Una variante che ha una più facile sotto di sé
  segue la stima, anche sotto il minimo. Durante l'allenamento le serie possono
  scendere sotto il previsto: l'adattamento serie per serie non cambia.
- Con i pesi non si sceglie mai un peso che darebbe meno ripetizioni del minimo:
  si resta su quello più leggero, tenuto al massimo.

**Peso più leggero troppo pesante**

Se anche il peso più leggero che hai dà meno ripetizioni del minimo (per i
14-17 anni il minimo è 8), l'app prima prova una variante più facile; se non c'è
la sostituisce con un altro esercizio della stessa zona che i tuoi attrezzi, la
tua età e il tuo livello permettono e che non è già nella sessione; se non c'è
nemmeno quello lo toglie dalla sessione. Vale anche per gli adulti. L'avviso
compare nella sessione e nella schermata di partenza dell'allenamento, per
esempio: "Alzate laterali sostituite da Piegamenti: il peso più leggero, 4 kg, è
troppo pesante per ora."

**Minorenni** (fonte: Faigenbaum & Myer, British Journal of Sports Medicine, 2010)

- Sotto i 14 anni: solo corpo libero e livello massimo 1.
- Da 14 a 17 anni: stesse regole degli adulti, con tre cautele. Promemoria
  "tecnica prima del peso" alla prima comparsa di un esercizio coi pesi. Mai
  meno di 8 ripetizioni negli esercizi coi pesi (stima prudente). Aumenti più
  lenti: "3 per 3" al posto di "2 per 2" (il numero 3 è una stima).
- La fase 1 non include il riscaldamento: per questo non va fatta usare ai
  minorenni finché non c'è la fase 3.

**Adattamento serie per serie**

- Durante l'allenamento inserisci quante ripetizioni (o secondi) hai fatto
  davvero. Una serie all'80 % del previsto o meno abbassa le serie successive a
  quanto fatto (stima).
- Se due sessioni di fila vanno molto sotto il previsto, la sessione dopo ha
  una serie in meno per esercizio (stima).

**Facile / Giusto / Duro**

- A fine sessione una domanda facoltativa. Vale per la prossima sessione fatta,
  non per una saltata.
- Duro: una serie in meno per esercizio, nessun aumento di carico. Giusto:
  nessun cambiamento oltre alle ripetizioni reali. Facile: nessun aumento di
  carico; a corpo libero al massimo +1 ripetizione.
- Per le kcal la risposta vale come fatica (RPE): Facile 3, Giusto 6, Duro 9.
  Sono valori scelti da noi (stima), al posto del voto a mano della v1.

### Correzioni dopo la revisione della fase 1

- Sotto i 14 anni il motore ignora scambi e voci del piano personale con esercizi
  zavorrati (o non ammessi dalle regole della persona: partner, livello): si usa
  la scelta normale; i livelli sono limitati a 1 dentro `levelsAt`, anche se
  l'età viene abbassata dopo il test.
- Il "Duro" (e l'effetto "sotto il previsto") passa alla prossima sessione
  fatta; una sessione passata né fatta né saltata non lo consuma.
- Una tenuta (esercizio a tempo) non è mai prescritta oltre 60 s, lo stesso
  tetto del contatore (stima, spec v2 §7.1): così il previsto si può sempre
  registrare.
- Le serie non registrate restano nella cronologia ai valori previsti, ma
  non fanno salire di livello (`assumed`).
- Golden `loads.golden.json` rigenerato: cambia solo lo scenario "load scale 80 %
  with carried capacities", dove la tenuta del Plank passa da 70-85 s a 60 s
  per il tetto sopra.

### Correzioni dopo la prova sul telefono (fase 1)

- Domanda di gravidanza solo se il sesso è femminile (6 domande per gli uomini,
  7 per le donne; la numerazione segue).
- Una variante a corpo libero che ha una più facile nella catena (`progression.easier`)
  e la cui stima è sotto `range.min` (per le tenute: sotto 15 s; la settimana di
  scarico non conta) viene sostituita dalla più facile, e così via lungo la
  catena, come per gli esercizi con pesi; avviso `easier` nella sessione. Se la
  più facile è già nella stessa sessione, l'esercizio si toglie (avviso
  `covered`: la zona la allena già la variante più facile; decisione di Andrea,
  2026-12-04; golden: in "heavy advanced man…" spariscono i `Pushups`, perché
  `Knee_Push-Up` è già nella sessione). Se la più facile non è fattibile per
  altri motivi (attrezzi, esclusa) resta quella. La variante più facile della catena resta a `range.min`. Nessun numero
  nuovo: usa i minimi esistenti.
- Catena della tirata: `Towel_Row` → `Inverted_Row` → `Chin-Up` → `Pullups`.
  `Band_Assisted_Pull-Up` (dopo `Scapular_Pull-Up`) non ha più `harder`: la
  catena è lineare e reciproca. Non cambiano `LEVEL_CHAIN` né `levelUp`.
- Il passaggio alla variante più facile scelto dopo 0 ripetizioni vale dalla
  sessione corrente in poi (`easierSwaps: { exerciseId, easierId, from, until? }`),
  le sessioni passate restano come registrate. L'originale torna dalla sessione
  dopo `until`, a `range.min` (come dopo una salita di livello), quando la variante
  più facile ha raggiunto `range.max` in tutte le serie in 2 sessioni consecutive
  (3 per 14-17 anni; per una tenuta: 60 s, il tetto del contatore, stima).
  Avviso `restored` quando torna.
- Cambiando il sesso nel profilo i livelli si ricalcolano dal test salvato; una
  zona già salita per progressione tiene il più alto; valgono dal giorno dopo.
- "Scarta" cancella anche le serie già registrate di quella sessione
  (`discardWorkout`).
- Golden `loads.golden.json` rigenerato (script temporaneo con lo stesso
  `encode`, verificato prima sul motore vecchio: riproduce il file
  byte per byte). Cambiano 8 scenari, perché le stime iniziali a corpo libero
  sotto `range.min` ora passano alla variante più facile (per esempio
  `Single_Leg_Glute_Bridge` → `Butt_Lift_Bridge`, `Chin-Up` → `Inverted_Row`).

### Una sola variante per catena in ogni sessione

- Regola: due esercizi della stessa catena di progressione (`progression.easier/harder`,
  per esempio `Wall_Push-Up` → … → `Push-Ups_With_Feet_Elevated`, o `Towel_Row` → … →
  `Pullups`) non stanno mai nella stessa sessione. L'identità della catena è
  `chainKey` (`src/data/exercises.ts`): l'id del membro più facile; senza
  collegamenti l'esercizio è una catena a sé.
- Dove vale: `fillTemplate` (anche per le scelte a mano salvate in `swaps`),
  `replacement()` e il ripiego a corpo libero di `easierVariant()` in `loads.ts`,
  e `swapPool` (il pulsante "un altro esercizio"; la catena dell'esercizio che si
  sta sostituendo resta libera). Scendere lungo la catena dello stesso esercizio
  (`chainEasier`) resta permesso, perché sostituisce quella voce. La regola
  `covered` resta come rete di sicurezza. Anche la lista manuale di
  `slotAlternatives` (TechniqueDetails) conosce la sessione e non offre varianti
  di catene già presenti (la catena dell'esercizio sostituito resta libera).
- Prima: la sessione FA di Andrea aveva sia `Push-Ups_With_Feet_Elevated` sia
  `Pushups` (il ragazzo di 16 anni aveva lo stesso difetto); ora no.
- Golden: `plan.golden.json` e `volume.golden.json` non cambiano (nessuno scenario
  aveva due membri di una catena nei modelli). `loads.golden.json` cambia solo in
  "heavy advanced man with dumbbells too heavy to start" (in realtà una donna di
  71 anni principiante con manubri da 12 kg: il nome fuorviante resta): il
  `Standing_Dumbbell_Press` troppo pesante non diventa più `Pushups` (stessa catena
  di `Knee_Push-Up`, poi tolto da `covered`) ma `Push-Up_Wide`, 4 ripetizioni,
  in coda alle sessioni al posto dei `Pushups` spariti. Rigenerato con uno script
  temporaneo con lo stesso `encode`, verificato prima sul motore vecchio (stesso
  file byte per byte).

### Un solo esercizio per schema di movimento in ogni sessione

- Regola: due esercizi di una sessione non condividono mai uno schema di
  movimento (`patterns`; l'unico esercizio con due schemi è
  `Push-Ups_With_Feet_Elevated`: `push_horizontal` e `push_vertical`). Prima la
  sessione FA di Andrea aveva `Push-Ups_With_Feet_Elevated` (nello slot
  `push_vertical`) e `Push-Up_Wide` (`push_horizontal`): due piegamenti dello
  stesso schema.
- Dove vale: `fillTemplate` (schemi già usati, anche per le scelte a mano salvate in
  `swaps`), `replacement()` e `easierVariant()` in `loads.ts`, e la discesa lungo la
  catena (`chainEasier`): se la variante più facile ripeterebbe lo schema di un altro
  esercizio, la voce è tolta con l'avviso `covered`.
- Modelli con lo stesso schema in due slot (di proposito: `PA` due `push_horizontal`
  e due `triceps`, `QA`/`QB` due `pull_horizontal` e due `biceps`, `PB` due
  `triceps`; per ripiego anche `pull_vertical` → `pull_horizontal` nei modelli `U*`): il
  secondo slot prende un altro schema della stessa zona, preferendo uno senza slot
  nel modello; se non c'è nulla di fattibile, è tolto.
- Costo: nei piani da 6-7 giorni (spinta/trazione/gambe) il volume settimanale di
  schiena e bicipiti scende a circa la metà (`middle_back` 16 → 8, `biceps` 21,5 →
  11,5 serie) e il secondo slot diventa spalle/avambracci (`Dumbbell_Shrug`,
  `Dumbbell_Flyes`, curl del polso). Nessuna regola nuova per compensare: da valutare.
- Prima settimana di Andrea (focus petto e schiena, 3 giorni da 45 minuti): FA era
  `Bodyweight_Squat`, `Push-Ups_With_Feet_Elevated`, `Towel_Row`,
  `Stiff-Legged_Dumbbell_Deadlift`, `Push-Up_Wide`; ora l'ultimo è `Plank`. FB
  perde `Push-Up_Wide` e `Towel_Row` (ora ha `Step-up_with_Knee_Raise` e
  `Superman`). Petto da 20 a 12 serie a settimana.
- Golden: `plan.golden.json` (3 scenari), `loads.golden.json` (7) e
  `volume.golden.json` (3) rigenerati con uno script temporaneo che riusa
  `encode` e layout dei file di test, verificato prima: lo stesso layout
  riproduce i tre file attuali byte per byte.

### Superman non occupa lo schema della tirata

- Causa: nei dati v1 `Superman` (estensione dei lombari, muscolo primario
  `lower_back`) aveva lo schema `pull_horizontal`. Con la regola "un solo
  esercizio per schema" occupava lo schema della tirata senza tirare, e nel piano di
  Andrea il `Towel_Row` della sessione FB cadeva come "già coperto".
- Correzione dei dati: `Superman` passa a `hinge` (come le altre estensioni dei
  lombari) ed è `swapOnly`: sceglie solo se non resta altro per lo schema, così
  non scalza lo stacco rumeno di chi ha già i manubri (il focus "schiena" include
  `lower_back` e lo avrebbe messo per primo). Zona: da `pull` a `posterior`.
- Effetto: nella prima settimana di Andrea FB ha il rematore con i
  manubri al posto di `Superman`. Senza attrezzi (donna sedentaria, ragazza di 13
  anni) lo slot `hinge`, che prima restava vuoto, ora ha `Superman` 2 x 10; senza
  attrezzi lo slot della tirata prende `Towel_Row` al posto di `Superman`.
- Golden: `plan`, `loads` e `volume` rigenerati (2 scenari su 23 per `plan` e `volume`, 3
  per `loads`: "no body weight log, EZ bar and bench", "exercise ball, medicine
  ball and dip bars, endurance" e, solo in `loads`, "heavy advanced man with
  dumbbells too heavy to start") con lo script temporaneo che riusa `encode` e
  layout dei test, verificato prima byte per byte.

### Test delle trazioni con la sbarra (soglie provvisorie da approvare)

Autorizzato da Andrea. Se tra gli attrezzi dichiarati c'è la sbarra (`bar`) il test
iniziale ha una prova in più, dopo i piegamenti: "Quante trazioni riesci a fare?" e,
se zero, "Quanti rematori inversi?" (zero va bene: è una risposta, livello 0; "Salta
prova" non salva nulla). Senza sbarra, o saltata, la tirata resta spinta - 1 (minimo 0).

- Dati: `FitnessTestResult.pull?: { variant: 'pullup' | 'row'; reps } | null`
  (opzionale nello schema, `STATE_VERSION` resta 4: i salvataggi vecchi si leggono).
- Il livello di tirata viene dalla prova, al massimo L2 (L3 solo dalla progressione) e al
  massimo L1 sotto i 14 anni (i tetti esistenti). Nessuna fonte citata nei documenti per
  le trazioni: **tutte stime (spec v2 §6.3), soglie provvisorie da approvare**, scelte
  prudenti e nello stile di quelle dei piegamenti (L1/L2 per sesso):

  | Misura           | Uomo L1 / L2 | Donna L1 / L2 |
  | ---------------- | ------------ | ------------- |
  | Trazioni         | 1 / 5        | 1 / 3         |
  | Rematore inverso | 5 / mai      | 3 / mai       |

  Motivi: il rematore inverso è la variante più facile della catena (come il piegamento
  sulle ginocchia per l'uomo: mai L2); la donna ha soglie più basse perché la forza
  relativa del busto è minore (stesso criterio dei piegamenti); 5 trazioni complete per
  un uomo sono già un risultato che non si improvvisa (L2 = più serie e carichi).

- Capacità di partenza della catena della tirata dall'esercizio misurato
  (`Pullups` o `Inverted_Row`), con le stesse conversioni lungo la catena (x0,6 per passo
  più difficile, x1,5 per passo più facile; stima).
- Ripetizioni e carichi: invariati, solo la capacità di partenza cambia.

### Volume di tirata almeno pari alla spinta

Regola di Andrea: nella settimana le serie di esercizi di tirata (zona `pull`: schiena,
bicipiti, spalle posteriori, trapezi, avambracci) sono almeno quelle di spinta (zona
`push`). Nessuna fonte: scelta di prudenza per la postura delle spalle, **stima**.

- Modelli (`constants.ts`): nei pieni corpo `FA` lo slot `push_vertical` diventa
  `pull_vertical`, in `FB` `push_horizontal` diventa `pull_horizontal`; in `UA`
  `triceps` diventa `rear_delts`. Prima, a 45 minuti, il pieno corpo teneva 2
  esercizi di spinta su 1 di tirata (con la spinta anche a 4 serie).
- Passo di bilanciamento (`balancePull` in `plan.ts`), dopo la scelta degli esercizi,
  sui modelli della settimana (ogni modello dello split una volta): finché la
  tirata è sotto la spinta, a un esercizio di tirata si aggiunge una serie (fino al
  massimo di serie dell'esercizio e dentro i minuti della sessione); se nessuno può
  crescere, si toglie una serie a un esercizio di spinta, prima quelli non
  privilegiati, mai sotto le serie di partenza del livello (2; 1 al livello 0).
  Non aggiunge né cambia esercizi: restano le regole di un solo esercizio per
  schema e per catena (la tirata ha due schemi: `pull_horizontal` e `pull_vertical`).
- Massimo di serie per esercizio: ora una sola funzione (`maxSets`), la stessa regola
  di prima (livello 0-1: 2; poi 3; 4 per i composti e i muscoli privilegiati, non in
  resistenza), usata anche da `fitToTime`.
- Limite: la regola vale sul piano (serie previste). Nel calcolo dei carichi un esercizio
  di tirata sotto il minimo del range scende lungo la catena e può essere tolto perché la
  variante più facile ripete uno schema già nella sessione (avviso `covered`): per
  Andrea nella settimana di introduzione (RIR 3) `Pullups` e `Chin-Up` cadono così e le
  serie di tirata effettive sono 10 contro 15 di spinta (previste: 20 contro 15).
- Senza attrezzi vale comunque: `Towel_Row` e `Superman` non richiedono nulla.
- Dopo la prova: `Straight-Arm_Dumbbell_Pullover` (petto primario, schema
  `pull_vertical` nei dati) conta come tirata. Nota aperta, non toccata.
- Golden: `plan`, `loads` e `volume` rigenerati (script temporaneo, layout dei test).
  Cambiano quasi tutti gli scenari con i pieni corpo (`FA`/`FB`) o `UA`: spalle e tricipiti
  scendono di 1,5-3,5 serie a settimana, la schiena sale di 3.

### La tirata misurata nel test ha la precedenza (`displaced`)

Caso di Andrea (5 trazioni, rematore inverso 10): a RIR 3 la stima di Pullups e Chin-Up è
sotto il minimo del range, la catena scende fino a `Inverted_Row`, ma `Inverted_Row` veniva
tolto ("covered") perché lo schema `pull_horizontal` era già occupato da un rematore con
manubrio da 3 kg. Risultato: niente tirata a corpo libero e tirata caricata 10 serie contro
15 di spinta. Stima della sbarra e della catena (spec v2 §6.3), scelta di prudenza.

- In `computeLoads` gli esercizi la cui catena è misurata dal test (`capacityFromTest`
  definito) si elaborano per primi; scendendo di catena non cedono lo schema a un esercizio
  non misurato: questo esce dalla sessione con l'avviso `displaced` (testo it/en) e al
  posto suo resta l'esercizio misurato, che eredita le sue serie entro `maxSets`.
- Dopo il caricamento, per ogni settimana senza scarico (non nei piani personali), si
  rifà il passo `balancePull` sul risultato: la tirata caricata è almeno la spinta anche
  quando un esercizio è tolto o sostituito. Limiti già esistenti: tirata fino a `maxSets`
  e al tempo della sessione; spinta mai sotto 2 serie (1 al livello 0).
- Andrea, prima settimana: `Inverted_Row` 4 x 8, 4 x 8, 4 x 8 al posto dei rematori da 3 kg;
  serie caricate 12 di tirata contro 12 di spinta. Chin-Up e Pullups tornano da soli quando
  la stima (con RIR più basso nelle settimane dopo) raggiunge il minimo.

### L'esercizio misurato dal test vince sulla scelta per livello

Deciso da Andrea il 2026-12-04 (correzione della decisione 22), precisato il 2026-12-05: se il
test ha misurato un esercizio a ripetizioni e le ripetizioni che la prima settimana permette (quelle
misurate meno le 3 di riserva) arrivano almeno al minimo del suo range (`repRange(...).min` per
l'obiettivo), lo slot del suo schema prende proprio quell'esercizio, non la variante più facile che
sceglierebbe `LEVEL_CHAIN`. Esempio: 12 rematori inversi (tirata L1, 12 − 3 = 9 ≥ 8) danno
`Inverted_Row`, non più `Towel_Row`; 3 rematori inversi lasciano `Towel_Row`. Sotto il minimo vale la
regola generale: variante più facile, mai ripetizioni sotto il range (8 piegamenti a terra danno
`Knee_Push-Up`; da 11 in su `Pushups`).
Vale dopo la scelta a mano dell'utente (`swaps`) e prima di `LEVEL_CHAIN`; l'esercizio deve
comunque essere fattibile (attrezzi, regole della persona, schema non già usato). Gli esercizi a
tempo (plank) restano alla scelta per livello. Le soglie dei livelli non cambiano. `computeLoads`
non ha eccezioni per l'esercizio misurato.

### Il pullover non conta come tirata nel pareggio

Deciso da Andrea il 2026-12-04 (decisione 8): `Straight-Arm_Dumbbell_Pullover` (muscolo primario
`chest`, schema `pull_vertical` nei dati) non conta come tirata in "serie di tirata >= serie di
spinta". Regola generale in `balanceZone()`: un esercizio della zona `pull` con `chest` tra i
primari non conta né per la tirata né per la spinta. Vale per `balancePull` e quindi anche per
`balanceLoadedWeeks`. Il pullover resta sceglibile: renderlo `swapOnly` faceva scegliere le
trazioni ai livelli 2-3 con la sbarra, e senza test misurato le trazioni scendevano lungo la catena
fino a sparire (avviso `covered`) nel profilo di esempio.

- Effetto: dove c'è il pullover la spinta perde serie e la tirata vera ne guadagna (profilo di
  esempio FA: panca 3 → 2, rematore 3 → 4; petto 9,5 → 8,5 serie a settimana).
- Caso limite: 4 giorni da 20 minuti con manubri, panca e sbarra. Il tempo non lascia spazio a
  un'altra serie di tirata e la spinta è già al minimo (2 serie): la tirata resta sotto (2 contro 6).
  Il test dell'invariante lo accetta solo quando ogni spinta è già al minimo e il budget è ≤ 20 min.
- Golden: `plan.golden.json` e `volume.golden.json` rigenerati (11 scenari) con lo script
  temporaneo che riusa `encode` e layout dei test, verificato prima byte per byte; `loads.golden.json`
  non cambia.

### Le sessioni passate tengono le serie bilanciate

Trovato dal collaudo (2026-12-04): `balanceLoadedWeeks` saltava le sessioni fatte, passate o con
serie registrate, che così tornavano alle serie di prima del pareggio (Andrea: rematore inverso
4 serie mostrate e fatte, 3 dopo il salvataggio; "14 di 14 serie" invece di 15). Ora il pareggio si
calcola su tutta la settimana; le sessioni ferme prendono quelle serie e un secondo passaggio
bilancia le altre senza toccarle (`balancePull(..., fixed)`). Se nella settimana cambia qualcosa
dopo, una sessione passata può ancora cambiare: da rivedere se succede.

### Serie alternate (A1, A2, A1, A2...)

Fare tante serie di fila dello stesso esercizio è noioso e allunga la sessione. Gli esercizi che non
usano gli stessi muscoli si fanno invece a turno: una serie del primo, una del secondo, e così via.

**Fonte.** Meta-analisi di Zhang, Weakley, García-Ramos et al., 2025 (PMC12011898; 19 studi): alternare
due esercizi dà gli stessi risultati di forza, resistenza e ipertrofia a parità di volume, in circa
metà del tempo, a patto che i due esercizi non usino gli stessi muscoli (coppie come spingere/tirare
o gambe/parte alta); due esercizi per lo stesso muscolo riducono il volume. Costi: sforzo percepito più
alto. **Limite**, come indicato da Andrea da uno studio del JSCR 2024: un piccolo svantaggio nella forza
massima per gli esercizi grandi, pesanti e multiarticolari. Non si cita altro: i dettagli di quello studio
non sono verificati qui.

**Regola (`src/engine/supersets.ts`).**

- Accoppiamento goloso nell'ordine della sessione. Due esercizi si accoppiano solo se **non hanno
  nessun muscolo primario in comune** e il primario dell'uno non è un secondario dell'altro (panca e
  French press no). Preferenza: spinta con tirata, poi gambe con parte alta, poi core con qualunque
  altro. Quel che resta senza compagno si fa di fila. Gli esercizi a tempo possono accoppiarsi.
- Con l'obiettivo **forza** gli esercizi con carico e multiarticolari restano di fila (limite del JSCR).
- La scheda personale dell'utente non viene toccata. I minorenni e i livelli 0-1 seguono le regole di
  sempre (limiti di serie, esercizi, 8 ripetizioni minime con carico): l'accoppiamento non le cambia.
- Recupero: `TIMING.supersetSwitch` = 30 s tra A1 e A2 (stima, compreso lo spostamento tra le due
  postazioni). Dopo A2 si aspetta `max(0, recupero(A1) − (serie A2 + 30 s), recupero(A2) − (serie A1 + 30 s))`,
  così ogni muscolo riposa almeno il recupero previsto. Se uno dei due ha finito le serie (o è saltato)
  l'altro continua con il recupero normale.
- Tempo: `sessionSeconds` conta le coppie (serie, scambi, attese, e ogni esercizio ha comunque il suo
  allestimento di 1 minuto). Quanti esercizi e quante serie si tengono lo decide però il modello di prima,
  con le serie di fila (`SUPERSET_EXTRA_VOLUME = false` in `constants.ts`): le serie alternate cambiano
  ordine, accoppiamento, recuperi e minuti stimati, e il tempo risparmiato accorcia la sessione, a parità
  di lavoro. Scelta prudente: un aumento del volume del 45-57 % tutto insieme, a blocco avviato e con lo
  sforzo percepito più alto delle serie alternate, è il rischio da evitare. Con `true` il tempo risparmiato
  tornerebbe in serie in più entro gli stessi tetti (serie massime per livello, numero di esercizi, livelli
  0-1, minorenni). Esempio, 45 minuti, 3 giorni, manubri 3-10 kg e sbarra, senza panca: stesse 14 serie
  per sessione, ma da 42, 44 e 45 minuti a 35, 36 e 38.
- In coppia l'accoppiamento si calcola sulla sessione di chi ha l'app e si applica per chiave di slot a
  tutti e due; l'ordine è A1 io, A1 partner, A2 io, A2 partner. Se la variante del partner condividesse
  muscoli con il suo compagno, si tiene la coppia (scelta prudente): il recupero minimo resta garantito
  dalla regola sopra.
