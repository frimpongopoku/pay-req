'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MI } from '@/components/ui/icons';

export function TabBar({ hasUpdates }: { hasUpdates: boolean }) {
  const p = usePathname();
  const on = (href: string) => (href === '/m' ? p === '/m' : p.startsWith(href));
  if (p.startsWith('/m/create')) return null;
  return (
    <nav className="m-tabs" aria-label="Tabs">
      <Link href="/m" className={'tab' + (on('/m') ? ' active' : '')} aria-current={on('/m') ? 'page' : undefined}>{MI.home}<span>Home</span></Link>
      <Link href="/m/requests" className={'tab' + (on('/m/requests') ? ' active' : '')} aria-current={on('/m/requests') ? 'page' : undefined}>{MI.inbox}<span>Requests</span></Link>
      <Link href="/m/create" className="fab" aria-label="New request">{MI.plus}</Link>
      <Link href="/m/updates" className={'tab' + (on('/m/updates') ? ' active' : '')} aria-current={on('/m/updates') ? 'page' : undefined}>
        <span className="ic-wrap">{MI.bell}{hasUpdates && !on('/m/updates') && <span className="dot" aria-label="New updates" />}</span>
        <span>Updates</span>
      </Link>
      <Link href="/m/profile" className={'tab' + (on('/m/profile') ? ' active' : '')} aria-current={on('/m/profile') ? 'page' : undefined}>{MI.profile}<span>You</span></Link>
    </nav>
  );
}
