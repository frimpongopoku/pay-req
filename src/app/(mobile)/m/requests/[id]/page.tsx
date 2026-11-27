import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getDb } from '@/lib/db';
import { getSessionUser } from '@/lib/session';
import { getOrgCache } from '@/lib/db/cached';
import { MPill } from '@/components/ui/Pill';
import { MI } from '@/components/ui/icons';
import { Thread } from '@/components/requests/Thread';
import { Composer } from '@/components/requests/Composer';
import { STAGES, stageIndex, money, stamp, shortAsset } from '@/lib/format';
import { receiptsTotal } from '@/lib/request-ops';
import { ReceiptUpload } from './_components/ReceiptUpload';
import { postMyComment } from './actions';

const NAMES = ['Submitted', 'Approved', 'Paid', 'Receipts in', 'Done'];

export default async function MobileRequestDetailPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await getSessionUser();
  const db = getDb();
  const [r, assets, events] = await Promise.all([
    db.getRequest(id), getOrgCache(user?.orgId ?? '').listAssets(), db.listRequestEvents(id),
  ]);
  if (!r || r.orgId !== user?.orgId) notFound();

  const asset = assets.find(a => a.id === r.asset);
  const idx = stageIndex(r.status);
  const denied = r.status === 'DENIED';
  const got = receiptsTotal(r);
  const outstanding = Math.max(0, r.amount - got);

  const at: Record<string, { ts: string; who: string; body: string }> = {};
  for (const e of events) {
    if (e.kind === 'created') at.SUBMITTED = { ts: e.ts, who: e.who, body: '' };
    if (e.kind === 'status' && e.status) at[e.status] = { ts: e.ts, who: e.who, body: e.body };
  }
  if (!at.SUBMITTED && r.submittedAt) at.SUBMITTED = { ts: r.submittedAt, who: r.requester, body: '' };

  const steps = denied
    ? [
        { name: 'Submitted', cls: 'done', ts: at.SUBMITTED ? stamp(at.SUBMITTED.ts) : r.submitted, note: '' },
        { name: `Not approved${at.DENIED ? ` by ${at.DENIED.who.split(' ')[0]}` : ''}`, cls: 'bad', ts: at.DENIED ? stamp(at.DENIED.ts) : '', note: at.DENIED?.body ?? '' },
      ]
    : STAGES.map((s, i) => {
        const done = i < idx || (i === idx && s === 'COMPLETED');
        const cur = i === idx && s !== 'COMPLETED';
        const e = at[s];
        let name = NAMES[i];
        if (s === 'APPROVED' && e && done) name = `Approved by ${e.who.split(' ')[0]}`;
        if (s === 'PAID' && e && done) name = `Paid to ${r.payee}`;
        let ts = e && (done || i === 0) ? stamp(e.ts) : '';
        if (cur) ts = s === 'SUBMITTED' ? (asset?.managers.length ? `Waiting for ${asset.managers.join(', ')}` : 'Waiting for an admin')
          : s === 'APPROVED' ? 'Payment on the way'
          : s === 'PAID' ? (got > 0 ? `${money(outstanding, r.currency)} still to account for` : 'Waiting on your receipt')
          : s === 'RECEIPTS_SUBMITTED' ? 'Being checked' : '';
        const note = done && e?.body && !e.body.startsWith('Moved back') && s !== 'RECEIPTS_SUBMITTED' ? e.body : '';
        return { name, cls: done ? 'done' : cur ? 'cur' : '', ts, note };
      });

  const canReceipt = r.status === 'PAID' || r.status === 'RECEIPTS_SUBMITTED';

  return (
    <>
      <div className="m-nav">
        <Link href="/m/requests" className="m-icon-btn" aria-label="Back to your requests">{MI.back}</Link>
        <span className="c mono">{r.id}</span>
        <span style={{ width: 44 }} />
      </div>

      {sp.new && (
        <div className="m-card m-success" role="status" style={{ background: 'var(--brand-tint)', borderColor: 'transparent', color: 'var(--brand-ink)', display: 'flex', gap: 10, alignItems: 'center' }}>
          {MI.check}<span style={{ fontSize: 14.5 }}>Sent. You&apos;ll see each step here as it happens.</span>
        </div>
      )}

      <header className="m-detail-head">
        <MPill status={r.status} />
        <h1 className="ttl">{r.title}</h1>
        <span className="big">{money(r.amount, r.currency)}</span>
        <span className="sub">{shortAsset(asset?.name)} · to {r.payee}</span>
      </header>

      {canReceipt || (r.receipts?.length ?? 0) > 0 ? (
        <section className="m-card" aria-labelledby="rc-h">
          <div style={{ display: 'flex', alignItems: 'baseline', marginBottom: 12 }}>
            <h2 id="rc-h" style={{ margin: 0, flex: 1 }}>Receipts</h2>
            <span className="num" style={{ fontSize: 14, fontWeight: 500, color: outstanding > 0 ? 'var(--st-rec)' : 'var(--st-done)' }}>
              {outstanding > 0 ? `${money(outstanding, r.currency)} to go` : 'All accounted for'}
            </span>
          </div>
          <div className="meter" style={{ marginBottom: (r.receipts?.length ?? 0) ? 14 : 0 }}><i style={{ width: `${Math.min(100, (got / Math.max(r.amount, 1)) * 100)}%` }} /></div>
          {(r.receipts ?? []).map((rc, i) => (
            <a key={i} href={rc.url} target="_blank" rel="noopener noreferrer" style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '8px 0', textDecoration: 'none', color: 'inherit' }}>
              <span style={{ width: 56, height: 56, borderRadius: 10, background: 'var(--surface-3)', overflow: 'hidden', display: 'grid', placeItems: 'center', flex: 'none', color: 'var(--ink-3)' }}>
                {/\.(png|jpe?g|gif|webp|heic)(\?|$)/i.test(rc.url) ? <img src={rc.url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : MI.receipt}
              </span>
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                <span style={{ fontSize: 15, fontWeight: 500 }}>{rc.label || 'Receipt'}</span>
                <span className="num muted" style={{ fontSize: 13.5 }}>{money(rc.amount, r.currency)} · {stamp(rc.addedAt)}</span>
              </span>
            </a>
          ))}
          {!(r.receipts?.length) && <p className="muted" style={{ margin: '12px 0 0', fontSize: 14, lineHeight: 1.5 }}>Take a photo of each receipt and enter the amount on it.</p>}
        </section>
      ) : null}

      {canReceipt && <ReceiptUpload requestId={r.id} currency={r.currency} outstanding={outstanding} startOpen={!!sp.receipt} />}

      <section className="m-card" aria-labelledby="pg-h">
        <h2 id="pg-h">Progress</h2>
        <ol className="m-vsteps">
          {steps.map((s, i) => (
            <li key={i} className={`m-vstep ${s.cls}`}>
              <span className="col-mark"><span className="mark" /><span className="line" /></span>
              <span className="body">
                <span className="name">{s.name}</span>
                {s.ts && <span className="ts">{s.ts}</span>}
                {s.note && <span className="note">{s.note}</span>}
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section className="m-card" aria-label="Details">
        <div className="kv">
          <span className="k">Pay to</span><span className="v">{r.payee}</span>
          <span className="k">Need by</span><span className="v">{r.deadline}</span>
          <span className="k">Reviewer</span><span className="v">{asset?.managers.length ? asset.managers.join(', ') : 'Any admin'}</span>
          {r.paidRef && <><span className="k">Payment ref</span><span className="v mono" style={{ fontSize: 13 }}>{r.paidRef}</span></>}
        </div>
        {r.purpose && <p style={{ margin: '14px 0 0', paddingTop: 14, borderTop: '1px solid var(--line-2)', fontSize: 14.5, lineHeight: 1.55, color: 'var(--ink-soft)', whiteSpace: 'pre-wrap' }}>{r.purpose}</p>}
      </section>

      {r.attachments.length > 0 && (
        <section className="m-card" aria-labelledby="fl-h">
          <h2 id="fl-h">Files</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {r.attachments.map((url, i) => {
              const name = decodeURIComponent(url.split('/').pop()?.split('?')[0] ?? url).replace(/^\d+-/, '');
              const isImage = /\.(png|jpe?g|gif|webp|heic)$/i.test(name);
              return (
                <a key={i} href={url} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none', width: 72 }}>
                  <span style={{ width: 72, height: 72, borderRadius: 10, overflow: 'hidden', background: 'var(--surface-3)', display: 'grid', placeItems: 'center' }}>
                    {isImage ? <img src={url} alt={name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span className="mono muted" style={{ fontSize: 11 }}>{name.split('.').pop()?.toUpperCase()}</span>}
                  </span>
                  <span className="muted" style={{ display: 'block', fontSize: 11.5, marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
                </a>
              );
            })}
          </div>
        </section>
      )}

      <section className="m-card" aria-labelledby="cv-h">
        <h2 id="cv-h">Messages</h2>
        <Thread events={events.filter(e => e.kind === 'comment' || e.kind === 'reminder')} viewerName={user?.name} mobile />
        <div style={{ marginTop: 14 }}>
          <Composer action={postMyComment.bind(null, r.id)} placeholder="Message the approver…" />
        </div>
      </section>

      <div style={{ height: canReceipt ? 90 : 16 }} />
    </>
  );
}
