'use client';
import { useState } from 'react';
import Link from 'next/link';
import type { Request, Asset } from '@/lib/db';
import { MI } from '@/components/ui/icons';
import { ReqCard } from '@/components/mobile/ReqCard';

type FilterId = 'open' | 'receipts' | 'all' | 'completed' | 'denied';

export function RequestsList({ requests, assetMap }: { requests: Request[]; assetMap: Record<string, Asset> }) {
  const counts = {
    open: requests.filter(r => !['COMPLETED', 'DENIED'].includes(r.status)).length,
    receipts: requests.filter(r => r.status === 'PAID').length,
    all: requests.length,
    completed: requests.filter(r => r.status === 'COMPLETED' || r.status === 'RECEIPTS_SUBMITTED').length,
    denied: requests.filter(r => r.status === 'DENIED').length,
  };
  const [filter, setFilter] = useState<FilterId>(counts.open ? 'open' : 'all');
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();
  const filtered = requests.filter(r => {
    const ok =
      filter === 'all' ? true :
      filter === 'open' ? !['COMPLETED', 'DENIED'].includes(r.status) :
      filter === 'receipts' ? r.status === 'PAID' :
      filter === 'completed' ? r.status === 'COMPLETED' || r.status === 'RECEIPTS_SUBMITTED' :
      r.status === 'DENIED';
    if (!ok) return false;
    if (!q) return true;
    return `${r.id} ${r.title} ${r.payee} ${assetMap[r.asset]?.name ?? ''}`.toLowerCase().includes(q);
  });

  const FILTERS: { id: FilterId; label: string }[] = [
    { id: 'open', label: 'Open' },
    { id: 'receipts', label: 'Need receipts' },
    { id: 'all', label: 'All' },
    { id: 'completed', label: 'Done' },
    { id: 'denied', label: 'Denied' },
  ];

  return (
    <>
      <h1 className="m-page-title">Your requests</h1>

      {requests.length > 0 && (
        <>
          <div className="m-filters" role="tablist" aria-label="Filter">
            {FILTERS.filter(f => f.id === 'all' || counts[f.id] > 0 || f.id === filter).map(f => (
              <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} className={'ch' + (filter === f.id ? ' active' : '')} onClick={() => setFilter(f.id)}>
                {f.label} <span className="n">{counts[f.id]}</span>
              </button>
            ))}
          </div>

          <div style={{ padding: '0 20px 14px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 10, height: 48, padding: '0 14px', borderRadius: 12, background: 'var(--surface)', border: '1px solid var(--line-input)', color: 'var(--ink-3)' }}>
              {MI.search}
              <span className="sr-only">Search your requests</span>
              <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search title, asset or payee"
                style={{ flex: 1, minWidth: 0, border: 0, outline: 0, background: 'transparent', fontSize: 16, fontFamily: 'inherit', color: 'var(--ink)' }} />
            </label>
          </div>
        </>
      )}

      {requests.length === 0 ? (
        <div className="m-empty">
          <div className="ill">{MI.inbox}</div>
          <h3>No requests yet</h3>
          <p>When you need to pay for something, send a request and follow it here.</p>
          <Link href="/m/create" className="btn-go">{MI.plus}New request</Link>
        </div>
      ) : filtered.length === 0 ? (
        <p className="muted" style={{ textAlign: 'center', padding: '28px 20px', fontSize: 14 }}>Nothing matches.</p>
      ) : (
        <div className="m-list">
          {filtered.map(r => <ReqCard key={r.id} r={r} assetName={assetMap[r.asset]?.name} />)}
        </div>
      )}
    </>
  );
}
