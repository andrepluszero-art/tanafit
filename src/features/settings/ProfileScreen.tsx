import { useTranslation } from 'react-i18next';

import { BackLink } from '@/components/BackLink';
import { Page } from '@/components/Layout';
import { ProfileHeader } from '@/features/person/ProfileHeader';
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
      <ProfileHeader person={people.me} subtitle={t('profile.mine')} />
      <ProfilePanel />
      <LoadScalePanel />
      <SocialPanel />
      <PairPanel />
    </Page>
  );
}
