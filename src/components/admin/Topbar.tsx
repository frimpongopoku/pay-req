'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { I } from '@/components/ui/icons';

const LABELS: Record<string, string> = {
  dashboard: 'Home', requests: 'Requests', assets: 'Assets', users: 'People',
  insights: 'Insights', settings: 'Settings', slack: 'Slack', org: 'Organization', new: 'New request',
};

export function Topbar({ orgName }: { orgName: string }) {
  const pathname = usePathname();
  const parts = pathname.split('/').filter(Boolean);
  const crumbs = parts.map((p, i) => ({
    label: LABELS[p] ?? decodeURIComponent(p),
    href: i < parts.length - 1 && p !== 'settings' ? '/' + parts.slice(0, i + 1).join('/') : null,
    mono: /^REQ-/i.test(p),
  }));
  const showNew = !pathname.startsWith('/requests/new');

  return (
    <header className="topbar">
      <nav className="crumbs" aria-label="Breadcrumb">
        <span className="sr-only">{orgName}</span>
        {crumbs.map((c, i) => (
          <span key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            {i > 0 && <span className="sep" aria-hidden="true">{I.chevR}</span>}
            {c.href
              ? <Link href={c.href}>{c.label}</Link>
              : <span className={'now' + (c.mono ? ' mono' : '')} aria-current="page">{c.label}</span>}
          </span>
        ))}
      </nav>
      <div className="spacer" />
      {showNew && (
        <Link href="/requests/new" className="btn primary sm">
          {I.plus}New request<span className="kbd" aria-hidden="true">C</span>
        </Link>
      )}
    </header>
  );
}
