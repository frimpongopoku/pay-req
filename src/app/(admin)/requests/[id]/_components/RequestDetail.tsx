'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { I } from '@/components/ui/icons';
import { RowMenu } from '@/components/ui/RowMenu';
import { FileUpload } from '@/components/ui/FileUpload';
import { ReceiptForm } from '@/components/requests/ReceiptForm';
import { money, stamp } from '@/lib/format';
import type { Receipt, RequestStatus } from '@/lib/db/types';
import { advanceStatus, rewindStatus, denyRequest, addAttachments, toggleExcluded, sendReminder, addReceipt } from '../actions';

type Dialog = null | 'deny' | 'paid';

export function DetailActions({ id, status, excluded, requesterFirst }: { id: string; status: RequestStatus; excluded: boolean; requesterFirst: string }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, start] = useTransition();

  function run(fn: () => Promise<{ ok: boolean; error?: string } | void>, done?: string) {
    setErr(null);
    start(async () => {
      const r = await fn();
      if (r && !r.ok) { setErr(r.error ?? 'Something went wrong'); return; }
      setDialog(null); setText('');
      if (done) { setMsg(done); setTimeout(() => setMsg(null), 2800); }
      router.refresh();
    });
  }

  const canRewind = !['SUBMITTED', 'UNDER_REVIEW', 'DENIED'].includes(status);
  const menu = [
    ...(canRewind ? [{ label: 'Move back a step', onClick: () => run(() => rewindStatus(id, status)) }] : []),
    { label: excluded ? 'Count in stats again' : 'Leave out of stats', onClick: () => run(() => toggleExcluded(id, excluded)) },
  ];

  return (
    <div className="acts">
      <RowMenu items={menu} />
      {(status === 'SUBMITTED' || status === 'UNDER_REVIEW') && (
        <>
          <button type="button" className="btn danger" disabled={busy} onClick={() => setDialog('deny')}>{I.x}Deny</button>
          <button type="button" className="btn primary" disabled={busy} onClick={() => run(() => advanceStatus(id, status), 'Approved')}>{I.check}Approve</button>
        </>
      )}
      {status === 'APPROVED' && (
        <button type="button" className="btn primary" disabled={busy} onClick={() => setDialog('paid')}>{I.check}Mark as paid</button>
      )}
      {status === 'PAID' && (
        <>
          <button type="button" className="btn" disabled={busy} onClick={() => run(() => advanceStatus(id, status, { note: 'Marked receipts in without all receipts' }))}>Mark receipts in</button>
          <button type="button" className="btn primary" disabled={busy} onClick={() => run(() => sendReminder(id), `Reminded ${requesterFirst}`)}>{I.send}Remind {requesterFirst}</button>
        </>
      )}
      {status === 'RECEIPTS_SUBMITTED' && (
        <button type="button" className="btn primary" disabled={busy} onClick={() => run(() => advanceStatus(id, status), 'Completed')}>{I.check}Mark complete</button>
      )}
      {(status === 'COMPLETED' || status === 'DENIED') && (
        <button type="button" className="btn" disabled={busy} onClick={() => run(() => advanceStatus(id, status, { note: 'Reopened' }))}>Reopen</button>
      )}
      {err && !dialog && <span className="small" role="alert" style={{ color: 'var(--st-den)', flexBasis: '100%', textAlign: 'right' }}>{err}</span>}

      {dialog && (
        <div className="modal-backdrop" onClick={() => !busy && setDialog(null)}>
          <form
            className="modal-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="dlg-h"
            onClick={e => e.stopPropagation()}
            onKeyDown={e => { if (e.key === 'Escape') setDialog(null); }}
            onSubmit={e => {
              e.preventDefault();
              if (dialog === 'deny') run(() => denyRequest(id, text), 'Denied');
              else run(() => advanceStatus(id, status, { paidRef: text }), 'Marked paid');
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
          >
            <h2 id="dlg-h" className="h2">{dialog === 'deny' ? `Deny this request?` : 'Mark as paid'}</h2>
            <div className="field">
              <label htmlFor="dlg-in">{dialog === 'deny' ? `Reason for ${requesterFirst} (optional)` : 'Transaction ID or reference (optional)'}</label>
              {dialog === 'deny'
                ? <textarea id="dlg-in" rows={3} autoFocus value={text} onChange={e => setText(e.target.value)} placeholder="For example: please get a second quote first" />
                : <input id="dlg-in" autoFocus className="mono" value={text} onChange={e => setText(e.target.value)} placeholder="e.g. MoMo transaction ID" />}
              {dialog === 'paid' && <span className="hint">{requesterFirst} is asked for receipts once this is marked paid.</span>}
            </div>
            {err && <div className="callout bad" role="alert">{err}</div>}
            <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setDialog(null)} disabled={busy}>Cancel</button>
              <button type="submit" className={'btn' + (dialog === 'deny' ? ' danger' : ' primary')} disabled={busy}>
                {busy ? 'Saving…' : dialog === 'deny' ? 'Deny request' : 'Mark as paid'}
              </button>
            </div>
          </form>
        </div>
      )}
      {msg && <div className="toast" role="status">{msg}</div>}
    </div>
  );
}

export function ReceiptsPanel({ id, currency, amount, receipts, outstanding, canAdd }: {
  id: string; currency: string; amount: number; receipts: Receipt[]; outstanding: number; canAdd: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const got = amount - outstanding;
  const over = receipts.reduce((s, r) => s + r.amount, 0) - amount;

  return (
    <section className="card glass" aria-labelledby="rc-h">
      <div className="card-h">
        <h2 id="rc-h">Receipts</h2>
        <span className="sub num">{receipts.length}</span>
        {canAdd && !adding && (
          <span className="right"><button type="button" className="btn sm" onClick={() => setAdding(true)}>{I.plus}Add receipt</button></span>
        )}
      </div>

      {adding && (
        <div style={{ marginBottom: 16, padding: 14, background: 'var(--surface-2)', borderRadius: 10 }}>
          <ReceiptForm currency={currency} outstanding={outstanding} action={addReceipt.bind(null, id)} onCancel={() => setAdding(false)} />
        </div>
      )}

      {receipts.length === 0 ? (
        <p className="muted" style={{ margin: '0 0 14px', fontSize: 13.5 }}>No receipts yet. The requester adds them from their phone once you mark the request paid.</p>
      ) : (
        <div className="rcpt-grid" style={{ marginBottom: 14 }}>
          {receipts.map((rc, i) => {
            const img = /\.(png|jpe?g|gif|webp|heic)(\?|$)/i.test(rc.url);
            return (
              <a key={i} href={rc.url} target="_blank" rel="noopener noreferrer" className="rcpt">
                <span className="img">{img ? <img src={rc.url} alt={rc.label || 'Receipt'} loading="lazy" /> : I.doc}</span>
                <figcaption>
                  <b>{rc.label || 'Receipt'}</b>
                  <span>{money(rc.amount, currency)} · {rc.addedBy.split(' ')[0]} · {stamp(rc.addedAt)}</span>
                </figcaption>
              </a>
            );
          })}
        </div>
      )}

      <div className="recon">
        <span><span>Paid</span>{money(amount, currency)}</span>
        <span><span>Receipts</span>{money(got + Math.max(0, over), currency)}</span>
        {over > 0.009
          ? <span style={{ fontWeight: 500, color: 'var(--st-rec)' }}><span>Receipts exceed payment by</span>{money(over, currency)}</span>
          : outstanding > 0.009
            ? <span style={{ fontWeight: 500 }}><span>Still to account for</span>{money(outstanding, currency)}</span>
            : <span style={{ fontWeight: 500, color: 'var(--st-done)' }}>Fully accounted for</span>}
      </div>
    </section>
  );
}

export function AttachmentsPanel({ id, existing }: { id: string; existing: string[] }) {
  const router = useRouter();
  const [, start] = useTransition();
  return (
    <FileUpload
      inputName="_unused"
      existing={existing}
      onUploadComplete={urls => start(async () => { await addAttachments(id, urls); router.refresh(); })}
    />
  );
}
