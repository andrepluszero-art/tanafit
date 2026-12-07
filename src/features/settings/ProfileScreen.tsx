import { useTranslation } from 'react-i18next';

import { BackLink } from '@/components/BackLink';
import { Muted, Page, Stack } from '@/components/Layout';
import { PersonBadge } from '@/features/person/PersonBadge';
import { usePeople } from '@/features/person/usePerson';

import { LoadScalePanel } from './LoadScalePanel';
import { PairPanel } from './PairPanel';
import { ProfilePanel } from './ProfilePanel';
import { SocialPanel } from './SocialPanel';

/** Your profile: who you are, the load scale, the Signal link and, at the bottom, training together. */
export function ProfileScreen() {
  const { t } = useTranslation();
  const people = usePeople();
  return (
    <Page>
      <BackLink />
      <Stack gap={1} as="header">
        <h1>{people.me.name}</h1>
        <Muted small>{t('profile.mine')}</Muted>
      </Stack>
      <PersonBadge person={people.me} />
      <ProfilePanel />
      <LoadScalePanel />
      <SocialPanel />
      <PairPanel />
    </Page>
  );
}
