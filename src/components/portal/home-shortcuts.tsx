import { Link } from '@/i18n/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { PORTAL_DOORS, type DoorKey, type PortalRole } from '@/lib/portal/doors';
import { formatNumber } from '@/lib/admin/format';
import { DOOR_ICONS } from './door-icons';

/** Every page of this portal as a small tile. A page the reader cannot open is `hidden`, never a locked door. */
export async function PortalHomeShortcuts({ role, counts = {}, hidden = [] }:
  { role: PortalRole; counts?: Partial<Record<DoorKey, number>>; hidden?: DoorKey[] }) {
  const [t, locale] = await Promise.all([getTranslations('portalShortcuts'), getLocale()]);
  return (
    <section className="portal-shortcuts" aria-labelledby="portal-pages-title" data-portal-shortcuts>
      <h2 className="ph-section-label" id="portal-pages-title">{t('title')}</h2>
      <div className="portal-shortcuts-grid">
        {PORTAL_DOORS[role].filter((door) => !hidden.includes(door.key)).map(({ key, href, tone }) => {
          const Icon = DOOR_ICONS[key], count = counts[key] || 0;
          return (
            <Link href={href} key={key} className="portal-shortcut" data-door={key} data-tone={tone}>
              <span className="portal-shortcut-icon">
                <Icon size={21} aria-hidden="true" />
                {count > 0 && <span className="portal-shortcut-count">{formatNumber(count, locale === 'en' ? 'en' : 'bn')}</span>}
              </span>
              <strong>{t(`door.${key as 'results'}`)}</strong>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
