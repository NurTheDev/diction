'use client';
import type { ReactNode } from 'react';
import { Link, usePathname } from '@/i18n/navigation';

export type PortalNavItem = { href: string; label: string; icon: ReactNode };

/** The fixed bar at the bottom of a phone; the same links are a tab row under the header on a computer. */
export function PortalNav({ items, label }: { items: PortalNavItem[]; label: string }) {
  const path = usePathname();
  const [home] = items;
  return (
    <nav className="portal-nav" aria-label={label} data-portal-nav>
      {items.map((item) => {
        const here = item === home ? path === item.href : path === item.href || path.startsWith(`${item.href}/`);
        return (
          <Link key={item.href} href={item.href} aria-current={here ? 'page' : undefined}>
            {item.icon}
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
