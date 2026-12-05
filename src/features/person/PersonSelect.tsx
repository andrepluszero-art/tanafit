import { useTranslation } from 'react-i18next';

import { Segmented } from '@/components/Segmented';
import { setViewed, useAppStore } from '@/store';

import { PersonBadge } from './PersonBadge';
import { usePeople } from './usePerson';

/**
 * Chooses whose plan and progress the screen shows: `(A) Andrea` or `(G) Giulia`.
 * Only there when a partner is active; otherwise it renders nothing at all.
 */
export function PersonSelect() {
  const { t } = useTranslation();
  const people = usePeople();
  const active = useAppStore((store) => !!store.partner && !!store.state.partner?.active);
  const viewed = useAppStore((store) => store.viewed);
  if (!active || !people.p2) return null;
  return (
    <Segmented
      legend={t('pair.select.label')}
      look="tabs"
      even
      value={viewed}
      onChange={setViewed}
      options={[
        { value: 'me', label: <PersonBadge person={people.me} /> },
        { value: 'p2', label: <PersonBadge person={people.p2} /> },
      ]}
    />
  );
}
