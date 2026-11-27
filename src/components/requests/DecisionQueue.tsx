'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Avatar } from '@/components/ui/Avatar';
import { I } from '@/components/ui/icons';
import { advanceStatus, denyRequest } from '@/app/(admin)/requests/[id]/actions';
import type { RequestStatus } from '@/lib/db/types';

export interface QueueItem {
  id: string;
  title: string;
  requester: string;
  assetName: string;
  amount: string;
  due: string;
  when: string;
  late: boolean;
  status: RequestStatus;
  flag?: string;
}

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
}

/**
 * Approve or deny straight from the list.
 * J/K move the focus, A approves, D asks for a reason then denies, Enter opens.
 */
export function DecisionQueue({ items: initial, total, keyboard = true }: { items: QueueItem[]; total: number; keyboard?: boolean }) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [focus, setFocus] = useState(0);
  const [denying, setDenying] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [, start] = useTransition();
  const rows = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => setItems(initial), [initial]);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), 3200); return () => clearTimeout(t); }, [msg]);

  const [leaving, setLeaving] = useState<Record<string, 'approve' | 'deny'>>({});

  // Let the row slide out (160ms, see .qrow.leaving) before it leaves the list.
  function drop(id: string, how: 'approve' | 'deny' = 'approve') {
    setLeaving(l => ({ ...l, [id]: how }));
    setTimeout(() => finish(id), 160);
  }

  function finish(id: string) {
    setLeaving(l => { const n = { ...l }; delete n[id]; return n; });
    setItems(xs => {
      const next = xs.filter(x => x.id !== id);
      setFocus(f => Math.min(f, Math.max(0, next.length - 1)));
      return next;
    });
  }

  function approve(it: QueueItem) {
    drop(it.id);
    start(async () => {
      const res = await advanceStatus(it.id, it.status);
      if (!res.ok) { setMsg(res.error); router.refresh(); }
      else setMsg(`Approved ${it.id}`);
    });
  }

  function deny(it: QueueItem) {
    const why = reason;
    setDenying(null); setReason('');
    drop(it.id, 'deny');
    start(async () => {
      const res = await denyRequest(it.id, why);
      if (!res.ok) { setMsg(res.error); router.refresh(); }
      else setMsg(`Denied ${it.id}`);
    });
  }

  useEffect(() => {
    if (!keyboard) return;
    function onKey(e: KeyboardEvent) {
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey || !items.length) return;
      const k = e.key.toLowerCase();
      const it = items[focus];
      if (k === 'j' || k === 'arrowdown') { e.preventDefault(); setFocus(f => Math.min(items.length - 1, f + 1)); }
      else if (k === 'k' || k === 'arrowup') { e.preventDefault(); setFocus(f => Math.max(0, f - 1)); }
      else if (k === 'a' && it) { e.preventDefault(); approve(it); }
      else if (k === 'd' && it) { e.preventDefault(); setDenying(it.id); }
      else if (k === 'enter' && it) { e.preventDefault(); router.push(`/requests/${it.id}`); }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => { rows.current[focus]?.scrollIntoView({ block: 'nearest' }); }, [focus]);

  if (!items.length) {
    return (
      <div className="empty">
        <div className="ic-w">{I.check}</div>
        <b>Nothing waiting on you</b>
        <p>New requests show up here as soon as your team submits them.</p>
      </div>
    );
  }

  return (
    <>
      <div role="list">
        {items.map((it, i) => (
          <div
            key={it.id}
            role="listitem"
            ref={el => { rows.current[i] = el; }}
            className={'qrow' + (keyboard && i === focus ? ' focus' : '') + (leaving[it.id] ? ` leaving ${leaving[it.id]}` : '')}
            onMouseEnter={() => setFocus(i)}
            style={{ flexWrap: denying === it.id ? 'wrap' : undefined }}
          >
            <Avatar name={it.requester} size={30} />
            <Link href={`/requests/${it.id}`} className="main-l">
              <span className="ttl">{it.title}</span>
              <span className="meta">
                <span className="mono">{it.id}</span><span aria-hidden="true">·</span>
                <span>{it.requester}</span><span aria-hidden="true">·</span><span>{it.assetName}</span><span aria-hidden="true">·</span><span>{it.when}</span>
                {it.flag && <span className="flag-chip">{I.alert}{it.flag}</span>}
              </span>
            </Link>
            <span className="amt">
              <b>{it.amount}</b>
              <span className={it.late ? 'late' : ''}>{it.due}</span>
            </span>
            <span className="acts">
              <button type="button" className="btn icon" aria-label={`Deny ${it.id}`} title="Deny (D)" style={{ color: 'var(--st-den)' }} onClick={() => setDenying(d => d === it.id ? null : it.id)}>
                {I.x}
              </button>
              <button type="button" className="btn" aria-label={`Approve ${it.id}`} title="Approve (A)" onClick={() => approve(it)}>
                <span style={{ color: 'var(--st-done)', display: 'grid' }}>{I.check}</span>Approve
              </button>
            </span>
            {denying === it.id && (
              <form
                style={{ flexBasis: '100%', display: 'flex', gap: 8, paddingLeft: 44 }}
                onSubmit={e => { e.preventDefault(); deny(it); }}
              >
                <label className="sr-only" htmlFor={`why-${it.id}`}>Reason for denying</label>
                <input
                  id={`why-${it.id}`}
                  autoFocus
                  className="input-base"
                  placeholder={`Tell ${it.requester.split(' ')[0]} why (optional)`}
                  value={reason}
                  onChange={e => setReason(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Escape') { setDenying(null); setReason(''); } }}
                  style={{ flex: 1, minHeight: 36 }}
                />
                <button type="button" className="btn" onClick={() => { setDenying(null); setReason(''); }}>Cancel</button>
                <button type="submit" className="btn" style={{ color: 'var(--st-den)' }}>Deny</button>
              </form>
            )}
          </div>
        ))}
      </div>
      {keyboard && (
        <div className="card-foot">
          <span className="row" style={{ gap: 6 }}><span className="kbd">J</span><span className="kbd">K</span>move</span>
          <span className="row" style={{ gap: 6 }}><span className="kbd">A</span>approve</span>
          <span className="row" style={{ gap: 6 }}><span className="kbd">D</span>deny with a reason</span>
          <span className="row" style={{ gap: 6 }}><span className="kbd">↵</span>open</span>
          <span className="spacer" />
          {total > items.length && <Link href="/requests?view=decide" style={{ color: 'var(--ink-2)' }}>{total - initial.length} more</Link>}
        </div>
      )}
      {msg && <div className="toast" role="status">{msg}</div>}
    </>
  );
}
