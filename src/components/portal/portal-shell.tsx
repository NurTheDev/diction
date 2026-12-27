import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';
import { InstallAppButton } from '@/components/admin/install-app-button';
import { PORTAL_DOORS, PORTAL_HOME, type DoorKey, type PortalRole } from '@/lib/portal/doors';
import { DOOR_ICONS } from './door-icons';
import { PortalNav } from './portal-nav';

/** The frame of every portal page: the install offer, the page, and the menu that is always in reach. */
export async function PortalShell({ role, hidden = [], children }: { role: PortalRole; hidden?: DoorKey[]; children: ReactNode }) {
  const t = await getTranslations('portalShortcuts');
  const bar = [{ key: 'home' as const, href: PORTAL_HOME[role] }, ...PORTAL_DOORS[role].filter((door) => door.bar && !hidden.includes(door.key))];
  return (
    <div className="portal-shell" data-portal-shell={role}>
      <PortalNav
        label={t('menu')}
        items={bar.map(({ key, href }) => {
          const Icon = DOOR_ICONS[key];
          return { href, label: t(`bar.${key as 'home'}`), icon: <Icon size={21} aria-hidden="true" /> };
        })}
      />
      <div className="portal-install"><InstallAppButton namespace="portalInstall" /></div>
      {children}
    </div>
  );
}
