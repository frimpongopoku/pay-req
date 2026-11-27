'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOut } from 'firebase/auth';
import { getFirebaseAuth } from '@/lib/firebase-client';
import { I } from '@/components/ui/icons';
import { Avatar } from '@/components/ui/Avatar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { openPalette } from './CommandPalette';

const navItems = [
  { href: '/dashboard', label: 'Home',     icon: I.home },
  { href: '/requests',  label: 'Requests', icon: I.inbox, count: true },
  { href: '/assets',    label: 'Assets',   icon: I.truck },
  { href: '/users',     label: 'People',   icon: I.users },
  { href: '/insights',  label: 'Insights', icon: I.chart },
];

const settingsItems = [
  { href: '/settings/slack', label: 'Slack',        icon: I.slack },
  { href: '/settings/org',   label: 'Organization', icon: I.settings },
];

interface Props {
  orgName: string;
  currency: string;
  userName: string;
  userRole: string;
  userHue: number;
  needsCount: number;
}

export function Sidebar({ orgName, currency, userName, userRole, userHue, needsCount }: Props) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === '/dashboard' ? pathname === href : pathname.startsWith(href));

  async function handleSignOut() {
    await signOut(getFirebaseAuth()).catch(() => {});
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/auth/signin';
  }

  return (
    <aside className="sidebar" aria-label="Main">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
        </span>
        <span className="brand-name">
          <b title={orgName}>{orgName}</b>
          <span>PayReq · {currency}</span>
        </span>
      </div>

      <button type="button" className="nav-search" onClick={openPalette}>
        {I.search}
        <span>Search or jump to…</span>
        <span className="kbd">⌘K</span>
      </button>

      <nav style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {navItems.map(item => (
          <Link
            key={item.href}
            href={item.href}
            className={'nav-item' + (isActive(item.href) ? ' active' : '')}
            aria-current={isActive(item.href) ? 'page' : undefined}
          >
            {item.icon}
            <span style={{ flex: 1 }}>{item.label}</span>
            {item.count && needsCount > 0 && (
              <span className="count" aria-label={`${needsCount} waiting for a decision`}>{needsCount > 99 ? '99+' : needsCount}</span>
            )}
          </Link>
        ))}
      </nav>

      <div className="nav-section">Settings</div>
      <nav style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {settingsItems.map(item => (
          <Link
            key={item.href}
            href={item.href}
            className={'nav-item' + (isActive(item.href) ? ' active' : '')}
            aria-current={isActive(item.href) ? 'page' : undefined}
          >
            {item.icon}
            <span>{item.label}</span>
          </Link>
        ))}
      </nav>

      <Popover>
        <PopoverTrigger asChild>
          <button type="button" className="org-card" style={{ border: 0, borderTop: '1px solid rgba(255,255,255,0.1)', background: 'transparent', font: 'inherit', textAlign: 'left', cursor: 'pointer', width: '100%', color: 'inherit' }}>
            <Avatar name={userName} size={30} hue={userHue} />
            <span style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{userName}</span>
              <span className="role">{userRole}</span>
            </span>
            <span style={{ color: 'rgba(230,241,236,0.5)', display: 'grid' }}>{I.chevUp}</span>
          </button>
        </PopoverTrigger>
        <PopoverContent side="top" align="start" className="w-56 p-1.5">
          <button type="button" className="row-menu-item" onClick={handleSignOut}>{I.logout}Sign out</button>
          <div style={{ padding: '6px 10px 4px', fontSize: 11.5, color: 'var(--ink-3)' }}>
            PayReq v{process.env.NEXT_PUBLIC_APP_VERSION ?? '—'}
          </div>
        </PopoverContent>
      </Popover>
    </aside>
  );
}
