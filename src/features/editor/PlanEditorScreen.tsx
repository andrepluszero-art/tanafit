import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, IconLink } from '@/components/Button';
import { Field, Input } from '@/components/Field';
import { Icon } from '@/components/Icon';
import { Muted, Page, Stack } from '@/components/Layout';
import { NumberInput } from '@/components/NumberInput';
import { Panel } from '@/components/Panel';
import { type CustomDay, type CustomItem, hasEquipment } from '@/engine';
import { useExerciseText } from '@/features/exercise/useExerciseText';
import { filterLibrary } from '@/features/exercises/filterLibrary';
import { useFormat } from '@/i18n/useFormat';
import { routeHref } from '@/lib/router';
import { actions, CATALOG, useAppStore } from '@/store';

import styles from './PlanEditorScreen.module.css';

const NEW_ITEM: Omit<CustomItem, 'exerciseId'> = { sets: 3, repsMin: 8, repsMax: 12, rest: 90 };
const MAX_RESULTS = 20;

function move<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  if (item !== undefined) next.splice(to, 0, item);
  return next;
}

/** Picks an exercise from the catalog, narrowed to the owned equipment. */
function Picker({ onPick }: { onPick: (id: string) => void }) {
  const { t } = useTranslation();
  const format = useFormat();
  const text = useExerciseText();
  const equipment = useAppStore((store) => store.state.equipment);
  const age = useAppStore((store) => store.state.profile.age);
  // Under 14 nothing weighted is offered (the engine would ignore it anyway).
  const offered =
    age !== null && age < 14 ? CATALOG.list.filter((e) => e.type !== 'weighted') : CATALOG.list;
  const [query, setQuery] = useState('');
  const results = filterLibrary(
    offered,
    { query, availability: 'owned' },
    {
      isAvailable: (e) => hasEquipment(e, equipment),
      inPlan: new Set(),
      nameOf: text.name,
      searchTextOf: (e) => `${e.name.en} ${e.name.it}`.toLocaleLowerCase(),
      locale: format.locale,
    },
  ).slice(0, MAX_RESULTS);

  return (
    <Stack gap={2}>
      <Field label={t('editor.search')}>
        {(control) => (
          <Input
            {...control}
            type="search"
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        )}
      </Field>
      <ul className={styles.results}>
        {results.map((exercise) => (
          <li key={exercise.id}>
            <Button block size="sm" onClick={() => onPick(exercise.id)}>
              {text.name(exercise)}
            </Button>
          </li>
        ))}
      </ul>
      {results.length === 0 && <Muted>{t('editor.noResults')}</Muted>}
    </Stack>
  );
}

type RowProps = {
  item: CustomItem;
  index: number;
  count: number;
  onChange: (changes: Partial<CustomItem>) => void;
  onMove: (to: number) => void;
  onRemove: () => void;
};

function ItemRow({ item, index, count, onChange, onMove, onRemove }: RowProps) {
  const { t } = useTranslation();
  const text = useExerciseText();
  const exercise = CATALOG.byId.get(item.exerciseId);
  const name = exercise ? text.name(exercise) : item.exerciseId;

  return (
    <li className={styles.item}>
      <div className={styles.itemHead}>
        <strong>{name}</strong>
        <div className={styles.actions}>
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('editor.up', { name })}
            disabled={index === 0}
            onClick={() => onMove(index - 1)}
          >
            ↑
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('editor.down', { name })}
            disabled={index === count - 1}
            onClick={() => onMove(index + 1)}
          >
            ↓
          </Button>
          <Button
            size="sm"
            variant="danger"
            aria-label={t('editor.remove', { name })}
            onClick={onRemove}
          >
            ×
          </Button>
        </div>
      </div>
      <div className={styles.numbers}>
        <Field label={t('editor.sets')}>
          {(control) => (
            <NumberInput
              {...control}
              integer
              min={1}
              max={10}
              value={item.sets}
              onCommit={(sets) => onChange({ sets })}
            />
          )}
        </Field>
        <Field label={t('editor.repsMin')}>
          {(control) => (
            <NumberInput
              {...control}
              integer
              min={1}
              max={100}
              value={item.repsMin}
              onCommit={(repsMin) =>
                onChange({ repsMin, repsMax: Math.max(repsMin, item.repsMax) })
              }
            />
          )}
        </Field>
        <Field label={t('editor.repsMax')}>
          {(control) => (
            <NumberInput
              {...control}
              integer
              min={1}
              max={100}
              value={item.repsMax}
              onCommit={(repsMax) =>
                onChange({ repsMax, repsMin: Math.min(repsMax, item.repsMin) })
              }
            />
          )}
        </Field>
        <Field label={t('editor.rest')}>
          {(control) => (
            <NumberInput
              {...control}
              integer
              min={0}
              max={600}
              value={item.rest}
              onCommit={(rest) => onChange({ rest })}
            />
          )}
        </Field>
      </div>
    </li>
  );
}

function DayForm({ initial, onClose }: { initial: CustomDay; onClose: () => void }) {
  const { t } = useTranslation();
  const [day, setDay] = useState(initial);
  const exists = useAppStore((store) =>
    store.state.customPlan.some((d) => d.weekday === initial.weekday),
  );
  const setItems = (items: CustomItem[]) => setDay({ ...day, items });

  return (
    <Panel>
      <Stack gap={3}>
        <Field label={t('editor.dayName')}>
          {(control) => (
            <Input
              {...control}
              maxLength={40}
              value={day.name}
              onChange={(event) => setDay({ ...day, name: event.target.value })}
            />
          )}
        </Field>
        <ul className={styles.items}>
          {day.items.map((item, index) => (
            <ItemRow
              key={`${item.exerciseId}-${index}`}
              item={item}
              index={index}
              count={day.items.length}
              onChange={(changes) =>
                setItems(day.items.map((it, i) => (i === index ? { ...it, ...changes } : it)))
              }
              onMove={(to) => setItems(move(day.items, index, to))}
              onRemove={() => setItems(day.items.filter((_, i) => i !== index))}
            />
          ))}
        </ul>
        <h2 className={styles.subheading}>{t('editor.add')}</h2>
        <Picker onPick={(exerciseId) => setItems([...day.items, { exerciseId, ...NEW_ITEM }])} />
        <div className={styles.actions}>
          <Button
            variant="primary"
            disabled={day.name.trim() === ''}
            onClick={() => {
              actions.saveCustomDay({ ...day, name: day.name.trim() });
              onClose();
            }}
          >
            {t('common.save')}
          </Button>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          {exists && (
            <Button
              variant="danger"
              onClick={() => {
                actions.deleteCustomDay(day.weekday);
                onClose();
              }}
            >
              {t('common.delete')}
            </Button>
          )}
        </div>
      </Stack>
    </Panel>
  );
}

export function PlanEditorScreen() {
  const { t } = useTranslation();
  const format = useFormat();
  const customPlan = useAppStore((store) => store.state.customPlan);
  const [editing, setEditing] = useState<CustomDay | null>(null);
  const weekdays = format.weekdays();

  return (
    <Page>
      <header className={styles.header}>
        <IconLink href={routeHref({ name: 'plan' })} label={t('common.back')}>
          <Icon name="back" />
        </IconLink>
        <h1 className={styles.title}>{t('editor.title')}</h1>
      </header>
      <Muted>{t('editor.intro')}</Muted>

      {editing ? (
        <DayForm key={editing.weekday} initial={editing} onClose={() => setEditing(null)} />
      ) : (
        <ul className={styles.items}>
          {weekdays.map((weekdayName, weekday) => {
            const day = customPlan.find((d) => d.weekday === weekday);
            return (
              <li key={weekday} className={styles.item}>
                <div className={styles.itemHead}>
                  <div>
                    <strong>{weekdayName}</strong>
                    <div>
                      {day ? (
                        `${day.name} · ${t('editor.exercises', { count: day.items.length })}`
                      ) : (
                        <Muted>{t('editor.freeDay')}</Muted>
                      )}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => setEditing(day ?? { weekday, name: weekdayName, items: [] })}
                  >
                    {day ? t('editor.edit') : t('editor.create')}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Page>
  );
}
