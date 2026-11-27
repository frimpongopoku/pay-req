'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Command } from 'cmdk';
import { I } from '@/components/ui/icons';
import type { RequestStatus } from '@/lib/db/types';

export type PaletteItem =
  | { kind: 'request'; id: string; href: string; title: string; sub: string; status: RequestStatus; statusLabel: string; amount: string; keywords: string }
  | { kind: 'asset' | 'person'; id: string; href: string; title: string; sub: string; keywords: string };

const PILL: Record<RequestStatus, string> = {
  SUBMITTED: 'submitted', UNDER_REVIEW: 'submitted', APPROVED: 'approved', PAID: 'paid',
  RECEIPTS_SUBMITTED: 'receipts', COMPLETED: 'completed', DENIED: 'denied',
};

const ACTIONS = [
  { label: 'New request', href: '/requests/new', icon: I.plus, kbd: 'C' },
  { label: 'Requests waiting for a decision', href: '/requests?view=decide', icon: I.inbox },
  { label: 'Requests to pay', href: '/requests?view=pay', icon: I.inbox },
  { label: 'Paid, waiting on receipts', href: '/requests?view=receipts', icon: I.receipt },
  { label: 'Overdue requests', href: '/requests?view=overdue', icon: I.clock },
  { label: 'Assets', href: '/assets', icon: I.truck },
  { label: 'People and invites', href: '/users', icon: I.users },
  { label: 'Insights', href: '/insights', icon: I.chart },
  { label: 'Slack settings', href: '/settings/slack', icon: I.slack },
  { label: 'Organization settings', href: '/settings/org', icon: I.settings },
];

export function openPalette() {
  window.dispatchEvent(new Event('payreq:palette'));
}

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
}

export function CommandPalette({ items }: { items: PaletteItem[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(o => !o);
        return;
      }
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '/') { e.preventDefault(); setOpen(true); }
      else if (e.key.toLowerCase() === 'c' && !open) { e.preventDefault(); router.push('/requests/new'); }
    }
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('payreq:palette', onOpen);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('payreq:palette', onOpen); };
  }, [router, open]);

  function go(href: string) {
    setOpen(false);
    setQ('');
    router.push(href);
  }

  const actionsOnly = q.startsWith('>');
  const query = actionsOnly ? q.slice(1) : q;
  const reqs = items.filter(i => i.kind === 'request');
  const assets = items.filter(i => i.kind === 'asset');
  const people = items.filter(i => i.kind === 'person');

  return (
    <Command.Dialog
      open={open}
      onOpenChange={(o) => { setOpen(o); if (!o) setQ(''); }}
      label="Search PayReq"
      overlayClassName="cmdk-overlay"
      contentClassName="cmdk-wrap"
      loop
    >
      <div className="cmdk">
        <div className="cmdk-in">
          {I.search}
          <Command.Input
            value={q}
            onValueChange={setQ}
            placeholder="Search requests, assets, people, or type > for actions"
            aria-label="Search"
          />
          <span className="kbd">esc</span>
        </div>
        <Command.List className="cmdk-list">
          <Command.Empty className="cmdk-empty">Nothing matches “{query.trim()}”.</Command.Empty>

          {!actionsOnly && query.trim() !== '' && (
            <>
              <Command.Group heading="Requests">
                {reqs.map(r => r.kind === 'request' && (
                  <Command.Item key={r.id} value={`${r.id} ${r.title}`} keywords={[r.keywords]} onSelect={() => go(r.href)} className="cmdk-it">
                    <span className="mono muted" style={{ fontSize: 12, width: 72, flex: 'none' }}>{r.id}</span>
                    <span className="t">{r.title}</span>
                    <span className={`pill ${PILL[r.status]}`}><span className="dot" />{r.statusLabel}</span>
                    <span className="num" style={{ fontSize: 13, minWidth: 84, textAlign: 'right' }}>{r.amount}</span>
                  </Command.Item>
                ))}
              </Command.Group>
              <Command.Group heading="Assets">
                {assets.map(a => (
                  <Command.Item key={a.id} value={`asset ${a.title}`} keywords={[a.keywords]} onSelect={() => go(a.href)} className="cmdk-it">
                    {I.truck}<span className="t">{a.title}</span><span className="muted" style={{ fontSize: 13 }}>{a.sub}</span>
                  </Command.Item>
                ))}
              </Command.Group>
              <Command.Group heading="People">
                {people.map(p => (
                  <Command.Item key={p.id} value={`person ${p.title}`} keywords={[p.keywords]} onSelect={() => go(p.href)} className="cmdk-it">
                    {I.users}<span className="t">{p.title}</span><span className="muted" style={{ fontSize: 13 }}>{p.sub}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            </>
          )}

          <Command.Group heading="Go to">
            {ACTIONS.map(a => (
              <Command.Item key={a.href} value={a.label} onSelect={() => go(a.href)} className="cmdk-it">
                {a.icon}<span className="t">{a.label}</span>{a.kbd && <span className="kbd">{a.kbd}</span>}
              </Command.Item>
            ))}
          </Command.Group>
        </Command.List>
        <div className="cmdk-foot">
          <span className="row" style={{ gap: 6 }}><span className="kbd">↑</span><span className="kbd">↓</span>move</span>
          <span className="row" style={{ gap: 6 }}><span className="kbd">↵</span>open</span>
          <span className="spacer" />
          <span>Type <span className="mono" style={{ color: 'var(--ink)' }}>&gt;</span> for actions only</span>
        </div>
      </div>
    </Command.Dialog>
  );
}
