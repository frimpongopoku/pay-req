'use client';
import { useState, useTransition } from 'react';
import Link from 'next/link';
import { I } from '@/components/ui/icons';
import { sendReminder, remindMany } from '@/app/(admin)/requests/[id]/actions';

export interface ReceiptItem {
  id: string;
  title: string;
  requester: string;
  amount: string;
  age: string;
  stale: boolean;
}

export function ReceiptsQueue({ items }: { items: ReceiptItem[] }) {
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function one(id: string) {
    setSent(s => new Set(s).add(id));
    start(async () => {
      const r = await sendReminder(id);
      setMsg(r.ok ? 'Reminder sent' : r.error);
      setTimeout(() => setMsg(null), 2800);
    });
  }
  function all() {
    setSent(new Set(items.map(i => i.id)));
    start(async () => {
      const r = await remindMany(items.map(i => i.id));
      setMsg(r.ok ? `Reminded ${r.done} ${r.done === 1 ? 'person' : 'people'}` : 'Could not send reminders');
      setTimeout(() => setMsg(null), 2800);
    });
  }

  return (
    <div className="card glass flush">
      <div className="card-bar">
        <h2>Paid, waiting on receipts</h2>
        <span className="muted num" style={{ fontSize: 13 }}>{items.length}</span>
        <span className="spacer" />
        {items.length > 1 && (
          <button type="button" className="btn sm" onClick={all} disabled={pending || sent.size === items.length}>{I.send}Remind all</button>
        )}
      </div>
      {items.map(r => (
        <div key={r.id} className="qrow">
          <Link href={`/requests/${r.id}`} className="main-l">
            <span className="ttl">{r.title}</span>
            <span className="meta"><span className="mono">{r.id}</span> · {r.requester}</span>
          </Link>
          <span className={'num' + (r.stale ? ' late' : '')} style={{ fontSize: 13, color: 'var(--ink-2)', flex: 'none' }}>{r.age}</span>
          <span className="num" style={{ fontSize: 14, fontWeight: 500, minWidth: 90, textAlign: 'right', flex: 'none' }}>{r.amount}</span>
          <button type="button" className="btn sm" onClick={() => one(r.id)} disabled={sent.has(r.id)}>
            {sent.has(r.id) ? 'Reminded' : 'Remind'}
          </button>
        </div>
      ))}
      {msg && <div className="toast" role="status">{msg}</div>}
    </div>
  );
}
