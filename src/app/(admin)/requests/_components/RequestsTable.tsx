'use client';
import { useState, useTransition, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import type { Request, Asset } from '@/lib/db';
import { Avatar } from '@/components/ui/Avatar';
import { Pill } from '@/components/ui/Pill';
import { I } from '@/components/ui/icons';
import { RowMenu } from '@/components/ui/RowMenu';
import { PaymentDetails } from '@/components/requests/PaymentDetails';
import { AmendRequestModal } from './AmendRequestModal';
import { deleteRequest } from '../actions';
import { advanceStatus, denyRequest, bulkDecide, sendReminder } from '../[id]/actions';

export type ViewId = 'decide' | 'pay' | 'receipts' | 'overdue' | 'done' | 'denied' | 'all';
export interface RowMeta { due: string; rel: string; late: boolean; soon: boolean; live: boolean; dup?: string; got: number }

const VIEWS: { id: ViewId; label: string; test: (r: Request, m: RowMeta) => boolean }[] = [
  { id: 'decide',   label: 'Needs decision',      test: r => r.status === 'SUBMITTED' || r.status === 'UNDER_REVIEW' },
  { id: 'pay',      label: 'To pay',              test: r => r.status === 'APPROVED' },
  { id: 'receipts', label: 'Waiting on receipts', test: r => r.status === 'PAID' },
  { id: 'overdue',  label: 'Overdue',             test: (_r, m) => m.late },
  { id: 'done',     label: 'Done',                test: r => r.status === 'COMPLETED' || r.status === 'RECEIPTS_SUBMITTED' },
  { id: 'denied',   label: 'Denied',              test: r => r.status === 'DENIED' },
  { id: 'all',      label: 'All',                 test: () => true },
];
const PAGE_SIZES = [25, 50, 100];

interface Props {
  requests: Request[];
  assetMap: Record<string, Asset>;
  meta: Record<string, RowMeta>;
  initialView: ViewId;
}

function pageNumbers(current: number, total: number): (number | '…')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  if (current <= 4) return [1, 2, 3, 4, 5, '…', total];
  if (current >= total - 3) return [1, '…', total - 4, total - 3, total - 2, total - 1, total];
  return [1, '…', current - 1, current, current + 1, '…', total];
}

function buildCSV(rows: Request[], assetMap: Record<string, Asset>) {
  const headers = ['ID', 'Title', 'Asset', 'Requester', 'Status', 'Amount', 'Currency', 'Deadline', 'Priority', 'Submitted', 'Payee', 'Paid ref'];
  const lines = rows.map(r => [
    r.id, r.title, assetMap[r.asset]?.name ?? r.asset, r.requester, r.status,
    r.amount, r.currency, r.deadline, r.priority, r.submitted, r.payee, r.paidRef ?? '',
  ].map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));
  return [headers.join(','), ...lines].join('\n');
}

function downloadBlob(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function esc(s: string) { return s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)); }

function printPDF(rows: Request[], assetMap: Record<string, Asset>, label: string) {
  const win = window.open('', '_blank');
  if (!win) return;
  const total = rows.filter(r => r.status !== 'DENIED').reduce((s, r) => s + r.amount, 0);
  const currency = rows[0]?.currency ?? '';
  win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>PayReq export</title>
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:-apple-system,system-ui,sans-serif;font-size:12px;color:#111318;padding:32px}
    h1{font-size:18px;font-weight:600;letter-spacing:-.01em}
    .meta{font-size:11px;color:#6B7180;margin:4px 0 18px}
    .stats{display:flex;gap:28px;margin-bottom:18px;padding:12px 0;border-top:1px solid #E6E5E0;border-bottom:1px solid #E6E5E0}
    .stat .val{font-size:15px;font-weight:600}.stat .lbl{font-size:10.5px;color:#6B7180;margin-top:2px}
    table{width:100%;border-collapse:collapse}
    th{padding:7px 8px;text-align:left;font-size:10.5px;font-weight:500;color:#6B7180;border-bottom:1px solid #E6E5E0}
    td{padding:7px 8px;border-bottom:1px solid #F2F1EC;font-size:11.5px}
    .num{text-align:right;font-variant-numeric:tabular-nums}.id{font-family:ui-monospace,monospace;color:#6B7180;font-size:10.5px}
    @media print{@page{margin:16mm}body{padding:0}}
  </style></head><body>
  <h1>PayReq · ${esc(label)}</h1>
  <div class="meta">${rows.length} request${rows.length !== 1 ? 's' : ''} · generated ${new Date().toLocaleString()}</div>
  <div class="stats">
    <div class="stat"><div class="val">${rows.length}</div><div class="lbl">Requests</div></div>
    <div class="stat"><div class="val">${rows.filter(r => !['COMPLETED', 'DENIED'].includes(r.status)).length}</div><div class="lbl">Still open</div></div>
    <div class="stat"><div class="val">${currency} ${total.toLocaleString()}</div><div class="lbl">Total, excluding denied</div></div>
  </div>
  <table><thead><tr><th>ID</th><th>Title</th><th>Asset</th><th>Requester</th><th>Status</th><th class="num">Amount</th><th>Due</th></tr></thead>
  <tbody>${rows.map(r => `<tr><td class="id">${esc(r.id)}</td><td>${esc(r.title)}</td><td>${esc((assetMap[r.asset]?.name ?? r.asset).split(' — ')[0])}</td><td>${esc(r.requester)}</td><td>${esc(r.status.replace(/_/g, ' ').toLowerCase())}</td><td class="num">${esc(r.currency)} ${r.amount.toLocaleString()}</td><td>${esc(r.deadline)}</td></tr>`).join('')}</tbody></table>
  <script>window.addEventListener('load',()=>window.print())</script></body></html>`);
  win.document.close();
}

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
}

export function RequestsTable({ requests, assetMap, meta, initialView }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const [view, setView] = useState<ViewId>(initialView);
  const [q, setQ] = useState(params.get('q') ?? '');
  const [assetFilter, setAssetFilter] = useState(params.get('asset') ?? '');
  const [requester, setRequester] = useState('');
  const [priority, setPriority] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showDates, setShowDates] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [amending, setAmending] = useState<Request | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), 3200); return () => clearTimeout(t); }, [msg]);

  // keep the view in the URL so it can be shared and survives refresh
  useEffect(() => {
    const sp = new URLSearchParams(params.toString());
    sp.set('view', view);
    if (assetFilter) sp.set('asset', assetFilter); else sp.delete('asset');
    if (q) sp.set('q', q); else sp.delete('q');
    router.replace(`${pathname}?${sp.toString()}`, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, assetFilter]);

  const requesters = useMemo(() => [...new Set(requests.map(r => r.requester))].sort(), [requests]);
  const assetsInUse = useMemo(() =>
    [...new Set(requests.map(r => r.asset))].filter(id => assetMap[id])
      .map(id => ({ id, name: assetMap[id].name.split(' — ')[0] })).sort((a, b) => a.name.localeCompare(b.name)),
  [requests, assetMap]);

  const base = useMemo(() => {
    const term = q.trim().toLowerCase();
    const from = dateFrom ? new Date(dateFrom).getTime() : null;
    const to = dateTo ? new Date(dateTo + 'T23:59:59').getTime() : null;
    return requests.filter(r => {
      if (assetFilter && r.asset !== assetFilter) return false;
      if (requester && r.requester !== requester) return false;
      if (priority && r.priority !== priority) return false;
      if (from || to) {
        const ts = r.submittedAt ? new Date(r.submittedAt).getTime() : null;
        if (!ts || (from && ts < from) || (to && ts > to)) return false;
      }
      if (term) {
        const hay = `${r.id} ${r.title} ${r.payee} ${r.requester} ${assetMap[r.asset]?.name ?? ''}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [requests, q, assetFilter, requester, priority, dateFrom, dateTo, assetMap]);

  const counts = useMemo(() => Object.fromEntries(VIEWS.map(v => [v.id, base.filter(r => v.test(r, meta[r.id])).length])), [base, meta]);
  const rows = useMemo(() => {
    const v = VIEWS.find(x => x.id === view)!;
    return base.filter(r => v.test(r, meta[r.id]))
      .sort((a, b) => (b.submittedAt ?? '').localeCompare(a.submittedAt ?? ''));
  }, [base, view, meta]);

  useEffect(() => { setPage(1); setSelected(new Set()); }, [view, q, assetFilter, requester, priority, dateFrom, dateTo, pageSize]);

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const paged = rows.slice((page - 1) * pageSize, page * pageSize);
  const preview = rows.find(r => r.id === previewId) ?? null;
  // Keep the last request rendered while the drawer slides out.
  const lastShown = useRef<Request | null>(null);
  if (preview) lastShown.current = preview;
  const shown = preview ?? lastShown.current;
  const previewIdx = preview ? paged.findIndex(r => r.id === preview.id) : -1;
  const filtersOn = [assetFilter, requester, priority, dateFrom, dateTo].filter(Boolean).length;

  function open(r: Request) {
    if (window.matchMedia('(min-width: 720px)').matches) setPreviewId(r.id);
    else router.push(`/requests/${r.id}`);
  }

  function toggle(id: string) {
    setSelected(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }
  const allOnPage = paged.length > 0 && paged.every(r => selected.has(r.id));
  function toggleAll() {
    setSelected(s => { const n = new Set(s); paged.forEach(r => allOnPage ? n.delete(r.id) : n.add(r.id)); return n; });
  }

  const selRows = rows.filter(r => selected.has(r.id));
  const selSum = selRows.reduce((s, r) => s + r.amount, 0);
  const selCur = selRows[0]?.currency ?? '';
  const selDecidable = selRows.filter(r => r.status === 'SUBMITTED' || r.status === 'UNDER_REVIEW');

  function bulk(decision: 'approve' | 'deny') {
    const ids = selDecidable.map(r => r.id);
    start(async () => {
      const res = await bulkDecide(ids, decision);
      setSelected(new Set());
      setMsg(res.ok ? `${decision === 'approve' ? 'Approved' : 'Denied'} ${res.done}${res.skipped ? `, skipped ${res.skipped} that had changed` : ''}` : (res.error ?? 'Something went wrong'));
      router.refresh();
    });
  }

  // J/K move through the preview; A/D decide when the preview is waiting for a decision
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey || !paged.length) return;
      const k = e.key.toLowerCase();
      if (k === 'j' || k === 'k') {
        e.preventDefault();
        const i = previewIdx < 0 ? 0 : Math.max(0, Math.min(paged.length - 1, previewIdx + (k === 'j' ? 1 : -1)));
        setPreviewId(paged[i].id);
      } else if (k === 'escape') {
        setPreviewId(null);
      } else if (k === 'enter' && preview) {
        router.push(`/requests/${preview.id}`);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const label = VIEWS.find(v => v.id === view)!.label;

  return (
    <>
      {amending && <AmendRequestModal request={amending} onClose={() => setAmending(null)} />}

      <div role="tablist" aria-label="Saved views" className="tabs" style={{ padding: '10px 14px', borderBottom: '1px solid var(--line-2)' }}>
        {VIEWS.map(v => (
          <button
            key={v.id}
            type="button"
            role="tab"
            aria-selected={view === v.id}
            className={'tab' + (v.id === 'overdue' && counts.overdue > 0 ? ' warn' : '')}
            onClick={() => { setView(v.id); setPreviewId(null); }}
          >
            {v.label} <b>{counts[v.id]}</b>
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', flex: 1, minHeight: 0, alignItems: 'stretch' }}>
        <section aria-label="Request list" style={{ flex: '3 1 560px', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', padding: '12px 16px' }}>
            <label className="inp-search" style={{ flex: '1 1 200px', maxWidth: 300 }}>
              {I.search}
              <span className="sr-only">Filter requests</span>
              <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Title, payee, person or REQ number" />
            </label>

            <span className={'chipf' + (assetFilter ? ' set' : '')}>
              {assetFilter ? <>Asset: {assetMap[assetFilter]?.name.split(' — ')[0] ?? assetFilter}</> : <>{I.plus}Asset</>}
              <select aria-label="Filter by asset" value={assetFilter} onChange={e => setAssetFilter(e.target.value)}>
                <option value="">Any asset</option>
                {assetsInUse.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </span>
            <span className={'chipf' + (requester ? ' set' : '')}>
              {requester ? <>By: {requester}</> : <>{I.plus}Requester</>}
              <select aria-label="Filter by requester" value={requester} onChange={e => setRequester(e.target.value)}>
                <option value="">Anyone</option>
                {requesters.map(n => <option key={n} value={n}>{n}</option>)}
              </select>
            </span>
            <span className={'chipf' + (priority ? ' set' : '')}>
              {priority ? <>Priority: {priority === 'med' ? 'medium' : priority}</> : <>{I.plus}Priority</>}
              <select aria-label="Filter by priority" value={priority} onChange={e => setPriority(e.target.value)}>
                <option value="">Any priority</option>
                <option value="high">High</option><option value="med">Medium</option><option value="low">Low</option>
              </select>
            </span>
            <button type="button" className={'chipf' + (dateFrom || dateTo ? ' set' : '')} onClick={() => setShowDates(s => !s)} aria-expanded={showDates}>
              {dateFrom || dateTo ? <>Submitted {dateFrom || '…'} to {dateTo || 'now'}</> : <>{I.plus}Date</>}
            </button>
            {filtersOn > 0 && (
              <button type="button" className="btn sm ghost" onClick={() => { setAssetFilter(''); setRequester(''); setPriority(''); setDateFrom(''); setDateTo(''); }}>Clear</button>
            )}
            <span className="spacer" />
            <button type="button" className="btn sm ghost" onClick={() => downloadBlob(buildCSV(rows, assetMap), `payreq-${view}.csv`, 'text/csv')}>{I.download}CSV</button>
            <button type="button" className="btn sm ghost" onClick={() => printPDF(rows, assetMap, label)}>{I.download}PDF</button>
          </div>

          {showDates && (
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', padding: '0 16px 12px', alignItems: 'flex-end' }}>
              <div className="field"><label htmlFor="df">Submitted from</label><input id="df" type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} /></div>
              <div className="field"><label htmlFor="dt">to</label><input id="dt" type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} /></div>
            </div>
          )}

          {requests.length === 0 ? (
            <div className="empty">
              <div className="ic-w">{I.inbox}</div>
              <b>No requests yet</b>
              <p>Payment requests from your team show up here. You can also create one yourself.</p>
              <Link href="/requests/new" className="btn primary" style={{ marginTop: 6 }}>{I.plus}New request</Link>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="tbl" style={{ minWidth: 760 }}>
                <thead>
                  <tr>
                    <th style={{ width: 20 }}><input type="checkbox" className="cb" aria-label="Select all on this page" checked={allOnPage} onChange={toggleAll} /></th>
                    <th>Request</th>
                    <th>Asset</th>
                    <th>Status</th>
                    <th className="num">Amount</th>
                    <th className="num">Due</th>
                    <th style={{ width: 40 }}><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {paged.length === 0 && (
                    <tr><td colSpan={7} className="muted" style={{ textAlign: 'center', height: 120 }}>
                      {filtersOn || q ? 'No requests match these filters.' : `Nothing in “${label}”.`}
                    </td></tr>
                  )}
                  {paged.map(r => {
                    const m = meta[r.id];
                    const asset = assetMap[r.asset];
                    const excluded = r.excluded || asset?.excluded;
                    return (
                      <tr key={r.id} className={preview?.id === r.id ? 'sel' : ''} onClick={() => open(r)} style={{ opacity: excluded ? 0.7 : 1 }}>
                        <td onClick={e => e.stopPropagation()}>
                          <input type="checkbox" className="cb" aria-label={`Select ${r.id}`} checked={selected.has(r.id)} onChange={() => toggle(r.id)} />
                        </td>
                        <td style={{ maxWidth: 340 }}>
                          <Link href={`/requests/${r.id}`} onClick={e => { e.preventDefault(); }} style={{ display: 'flex', flexDirection: 'column', gap: 3, textDecoration: 'none', color: 'inherit' }}>
                            <span style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 6 }}>
                              {r.priority === 'high' && <span style={{ color: 'var(--st-den)', display: 'grid' }} title="High priority">{I.flag}</span>}
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.title}</span>
                            </span>
                            <span className="muted" style={{ fontSize: 12.5, display: 'flex', gap: 6, alignItems: 'center' }}>
                              <span className="mono">{r.id}</span> · {r.requester}
                              {m?.dup && <span className="flag-chip">Looks like {m.dup}</span>}
                              {excluded && <span className="pill neutral" style={{ height: 18, fontSize: 11 }}>Not in stats</span>}
                            </span>
                          </Link>
                        </td>
                        <td style={{ color: 'var(--ink-2)', whiteSpace: 'nowrap' }}>{asset?.name.split(' — ')[0] ?? r.asset}</td>
                        <td><Pill status={r.status} /></td>
                        <td className="num" style={{ fontWeight: 500, whiteSpace: 'nowrap' }}>{r.currency} {r.amount.toLocaleString()}</td>
                        <td className="num" style={{ whiteSpace: 'nowrap' }}>
                          <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
                            <span style={{ color: m?.live ? 'var(--ink)' : 'var(--ink-3)' }}>{m?.due ?? r.deadline}</span>
                            {m?.rel && <span style={{ fontSize: 12, fontWeight: 500, color: m.late ? 'var(--attention-ink)' : m.soon ? 'var(--st-rec)' : 'var(--ink-3)' }}>{m.rel}</span>}
                          </span>
                        </td>
                        <td onClick={e => e.stopPropagation()}>
                          <RowMenu items={[
                            { label: 'Open', onClick: () => router.push(`/requests/${r.id}`) },
                            { label: 'Amend', disabled: r.status === 'COMPLETED', onClick: () => setAmending(r) },
                            { label: 'Delete', danger: true, onClick: () => {
                              if (!confirm(`Delete “${r.title}”? This can't be undone.`)) return;
                              start(() => deleteRequest(r.id));
                            } },
                          ]} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div style={{ flex: 1 }} />

          {selected.size > 0 && (
            <div className="bulkbar" role="toolbar" aria-label="Bulk actions">
              <span className="num" style={{ fontSize: 13, marginRight: 8 }}>{selected.size} selected · {selCur} {selSum.toLocaleString()}</span>
              {selDecidable.length > 0 && (
                <>
                  <button type="button" className="btn" disabled={pending} onClick={() => bulk('approve')}>
                    <span style={{ color: '#7FD59A', display: 'grid' }}>{I.check}</span>Approve {selDecidable.length === selected.size ? (selected.size === 2 ? 'both' : 'all') : selDecidable.length}
                  </button>
                  <button type="button" className="btn" disabled={pending} onClick={() => { if (confirm(`Deny ${selDecidable.length} request${selDecidable.length === 1 ? '' : 's'}?`)) bulk('deny'); }}>Deny</button>
                </>
              )}
              <button type="button" className="btn" onClick={() => downloadBlob(buildCSV(selRows, assetMap), 'payreq-selected.csv', 'text/csv')}>Export</button>
              <button type="button" className="btn" aria-label="Clear selection" onClick={() => setSelected(new Set())} style={{ padding: '0 8px' }}>{I.x}</button>
            </div>
          )}

          {rows.length > pageSize && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 16px', borderTop: '1px solid var(--line-2)', flexWrap: 'wrap' }}>
              <span className="muted num" style={{ fontSize: 13 }}>{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, rows.length)} of {rows.length}</span>
              <span className="spacer" />
              <button type="button" className="btn sm ghost icon" aria-label="Previous page" disabled={page === 1} onClick={() => setPage(p => p - 1)}>‹</button>
              {pageNumbers(page, totalPages).map((p, i) => p === '…'
                ? <span key={`e${i}`} className="muted">…</span>
                : <button key={p} type="button" className={'btn sm' + (p === page ? '' : ' ghost')} aria-current={p === page ? 'page' : undefined} onClick={() => setPage(p)}>{p}</button>)}
              <button type="button" className="btn sm ghost icon" aria-label="Next page" disabled={page === totalPages} onClick={() => setPage(p => p + 1)}>›</button>
              <select aria-label="Rows per page" value={pageSize} onChange={e => setPageSize(Number(e.target.value))} className="input-base" style={{ width: 'auto', minHeight: 30, padding: '0 8px', fontSize: 12.5 }}>
                {PAGE_SIZES.map(s => <option key={s} value={s}>{s} per page</option>)}
              </select>
            </div>
          )}
        </section>

      </div>

      {/* Floating drawer above the list: the table never reflows. Stays mounted so it can slide out. */}
      <aside
        className={'drawer' + (preview ? ' open' : '')}
        aria-label={shown ? `Preview of ${shown.id}` : 'Preview'}
        aria-hidden={!preview}
        inert={!preview}
      >
        {shown && (
          <Preview
            key={shown.id}
            r={shown}
            asset={assetMap[shown.asset]}
            meta={meta[shown.id]}
            onClose={() => setPreviewId(null)}
            onDone={(text) => { setMsg(text); router.refresh(); }}
          />
        )}
      </aside>

      {msg && <div className="toast" role="status">{msg}</div>}
    </>
  );
}

function Preview({ r, asset, meta, onClose, onDone }: { r: Request; asset?: Asset; meta?: RowMeta; onClose: () => void; onDone: (msg: string) => void }) {
  const [note, setNote] = useState('');
  const [ref, setRef] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const panel = useRef<HTMLDivElement>(null);
  const first = r.requester.split(' ')[0];

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, done: string) {
    setErr(null);
    start(async () => {
      const res = await fn();
      if (!res.ok) setErr(res.error ?? 'Something went wrong');
      else onDone(done);
    });
  }

  const outstanding = Math.max(0, r.amount - (meta?.got ?? 0));

  return (
    <div ref={panel} style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <div style={{ padding: '18px 22px 16px', display: 'flex', flexDirection: 'column', gap: 10, borderBottom: '1px solid var(--line-2)' }}>
        <div className="row" style={{ gap: 8 }}>
          <span className="mono muted" style={{ fontSize: 12.5 }}>{r.id}</span>
          <Pill status={r.status} />
          <span className="spacer" />
          <Link href={`/requests/${r.id}`} className="btn sm ghost">Open{I.ext}</Link>
          <button type="button" className="btn sm ghost icon" aria-label="Close preview" onClick={onClose}>{I.x}</button>
        </div>
        <h2 style={{ margin: 0, fontSize: 19, fontWeight: 600, letterSpacing: '-0.015em', lineHeight: 1.3 }}>{r.title}</h2>
        <div className="num" style={{ fontSize: 28, fontWeight: 600, letterSpacing: '-0.025em' }}>{r.currency} {r.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
      </div>

      <div style={{ padding: '16px 22px', display: 'grid', gridTemplateColumns: '108px minmax(0, 1fr)', gap: '12px 14px', borderBottom: '1px solid var(--line-2)', alignItems: 'baseline' }}>
        <span className="dt">Requested by</span>
        <span className="dd row" style={{ gap: 8 }}><Avatar name={r.requester} size={22} />{r.requester}</span>
        <span className="dt">Asset</span><span className="dd">{asset?.name ?? r.asset}</span>
        <span className="dt">Pay to</span><span className="dd">{r.payee}</span>
        <span className="dt">Method</span><span className="dd"><PaymentDetails d={r.payeeDetails} /></span>
        <span className="dt">Due</span><span className={'dd' + (meta?.late ? ' late' : '')}>{meta?.due ?? r.deadline}{meta?.rel ? ` · ${meta.rel}` : ''}</span>
        {r.attachments.length > 0 && <><span className="dt">Files</span><span className="dd">{r.attachments.length} attached</span></>}
        {r.purpose && <><span className="dt">Why</span><span className="dd" style={{ lineHeight: 1.5, color: 'var(--ink-soft)' }}>{r.purpose}</span></>}
      </div>

      {meta?.dup && (
        <div style={{ padding: '14px 22px 0' }}>
          <div className="callout warn">{I.alert}<span>This looks like <Link href={`/requests/${meta.dup}`} style={{ fontWeight: 500 }}>{meta.dup}</Link>: same asset, similar payee, amount or title. Check it isn't paid twice.</span></div>
        </div>
      )}

      <div style={{ flex: 1 }} />

      <div style={{ padding: '16px 22px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {err && <div className="callout bad">{err}</div>}
        {(r.status === 'SUBMITTED' || r.status === 'UNDER_REVIEW') && (
          <>
            <label htmlFor="pv-note" className="dt">Note to {first} (optional)</label>
            <textarea id="pv-note" rows={2} className="input-base" placeholder="Sent with your decision" value={note} onChange={e => setNote(e.target.value)} style={{ resize: 'none' }} />
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="btn danger" style={{ flex: 1 }} disabled={pending} onClick={() => run(() => denyRequest(r.id, note), `Denied ${r.id}`)}>Deny</button>
              <button type="button" className="btn primary" style={{ flex: 2 }} disabled={pending} onClick={() => run(() => advanceStatus(r.id, r.status, { note }), `Approved ${r.id}`)}>{I.check}Approve</button>
            </div>
          </>
        )}
        {r.status === 'APPROVED' && (
          <>
            <label htmlFor="pv-ref" className="dt">Transaction ID or reference (optional)</label>
            <input id="pv-ref" className="input-base mono" placeholder="e.g. MoMo transaction ID" value={ref} onChange={e => setRef(e.target.value)} />
            <button type="button" className="btn primary" disabled={pending} onClick={() => run(() => advanceStatus(r.id, r.status, { paidRef: ref }), `Marked ${r.id} paid`)}>{I.check}Mark as paid</button>
          </>
        )}
        {r.status === 'PAID' && (
          <>
            <p className="muted num" style={{ margin: 0, fontSize: 13 }}>{meta?.got ? `${r.currency} ${outstanding.toLocaleString()} still to account for.` : `No receipts yet from ${first}.`}</p>
            <button type="button" className="btn primary" disabled={pending} onClick={() => run(() => sendReminder(r.id), `Reminded ${first}`)}>{I.send}Remind {first}</button>
          </>
        )}
        {r.status === 'RECEIPTS_SUBMITTED' && (
          <button type="button" className="btn primary" disabled={pending} onClick={() => run(() => advanceStatus(r.id, r.status), `Completed ${r.id}`)}>{I.check}Mark complete</button>
        )}
        <div className="muted" style={{ fontSize: 12, display: 'flex', gap: 10 }}>
          <span className="row" style={{ gap: 5 }}><span className="kbd">J</span><span className="kbd">K</span>next / previous</span>
          <span className="row" style={{ gap: 5 }}><span className="kbd">↵</span>open</span>
        </div>
      </div>
    </div>
  );
}
