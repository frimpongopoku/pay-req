'use client';
import { useState } from 'react';
import { I } from '@/components/ui/icons';
import type { PayeeDetails } from '@/lib/db/types';

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn sm ghost icon"
      aria-label={done ? 'Copied' : `Copy ${label}`}
      title={done ? 'Copied' : `Copy ${label}`}
      style={{ height: 26, width: 26, color: done ? 'var(--st-done)' : 'var(--ink-3)' }}
      onClick={async () => {
        try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* clipboard blocked */ }
      }}
    >
      {done ? I.check : I.copy}
    </button>
  );
}

const NETWORK: Record<string, string> = { mtn: 'MTN MoMo', telecel: 'Telecel Cash', vodafone: 'Telecel Cash', airteltigo: 'AT Money', at: 'AT Money' };

/** How the payee should be paid, with one-tap copy for the number. */
export function PaymentDetails({ d }: { d?: PayeeDetails }) {
  if (!d?.method) return <span className="muted">Not given</span>;
  if (d.method === 'momo') {
    const net = NETWORK[(d.momoNetwork ?? '').toLowerCase()] ?? d.momoNetwork ?? 'Mobile money';
    return (
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
          <span>{net}</span>
          {d.momoNumber && <><span className="mono" style={{ fontSize: 13 }}>{d.momoNumber}</span><CopyButton value={d.momoNumber} label="number" /></>}
        </span>
        {d.momoName && <span className="muted" style={{ fontSize: 13 }}>Account name: {d.momoName}</span>}
      </span>
    );
  }
  if (d.method === 'bank') {
    return (
      <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
          <span>{d.bankName ?? 'Bank transfer'}</span>
          {d.accountNumber && <><span className="mono" style={{ fontSize: 13 }}>{d.accountNumber}</span><CopyButton value={d.accountNumber} label="account number" /></>}
        </span>
        {d.accountName && <span className="muted" style={{ fontSize: 13 }}>Account name: {d.accountName}</span>}
      </span>
    );
  }
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      {d.reference ? <><span>{d.reference}</span><CopyButton value={d.reference} label="reference" /></> : <span className="muted">Other</span>}
    </span>
  );
}
