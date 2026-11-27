import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getDb } from '@/lib/db';
import { getSessionUser } from '@/lib/session';
import { getOrgCache } from '@/lib/db/cached';
import { Avatar } from '@/components/ui/Avatar';
import { Pill } from '@/components/ui/Pill';
import { I } from '@/components/ui/icons';
import { PaymentDetails, CopyButton } from '@/components/requests/PaymentDetails';
import { Thread } from '@/components/requests/Thread';
import { Composer } from '@/components/requests/Composer';
import { STAGES, STAGE_NAMES, stageIndex, money, dueLabel, stamp, shortAsset, findLikelyDuplicate } from '@/lib/format';
import { receiptsTotal } from '@/lib/request-ops';
import { DetailActions, ReceiptsPanel, AttachmentsPanel } from './_components/RequestDetail';
import { postComment } from './actions';

const TYPE_ICON = { car: I.car, building: I.building, device: I.device, machine: I.machine, other: I.package } as const;

export default async function RequestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = getDb();
  const user = await getSessionUser();
  const orgId = user?.orgId ?? '';
  const cache = getOrgCache(orgId);

  const [r, assets, all, org, events, people] = await Promise.all([
    db.getRequest(id), cache.listAssets(), cache.listRequests(), cache.getOrg(), db.listRequestEvents(id), cache.listUsers(),
  ]);
  if (!r || r.orgId !== orgId) notFound();
  const asset = assets.find(a => a.id === r.asset);
  const cur = org?.currency ?? r.currency;
  const now = new Date();

  // neighbours for prev / next
  const ordered = [...all].sort((a, b) => (b.submittedAt ?? '').localeCompare(a.submittedAt ?? ''));
  const idx = ordered.findIndex(x => x.id === r.id);
  const prevId = idx > 0 ? ordered[idx - 1].id : null;
  const nextId = idx >= 0 && idx < ordered.length - 1 ? ordered[idx + 1].id : null;

  // step timestamps from the event log (latest event per status)
  const reached: Record<string, { ts: string; who: string }> = {};
  for (const e of events) {
    if (e.kind === 'created') reached.SUBMITTED = { ts: e.ts, who: e.who };
    if (e.kind === 'status' && e.status) reached[e.status] = { ts: e.ts, who: e.who };
  }
  if (!reached.SUBMITTED && r.submittedAt) reached.SUBMITTED = { ts: r.submittedAt, who: r.requester };
  const denied = r.status === 'DENIED';
  const cur_i = stageIndex(r.status);

  const got = receiptsTotal(r);
  const outstanding = Math.max(0, r.amount - got);
  const showReceipts = ['PAID', 'RECEIPTS_SUBMITTED', 'COMPLETED'].includes(r.status) || (r.receipts?.length ?? 0) > 0;
  const due = dueLabel(r.deadline, now, r.submittedAt);
  const open = r.status !== 'COMPLETED' && r.status !== 'DENIED';
  const pending = ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED'].includes(r.status);
  const dup = open ? findLikelyDuplicate(r, all) : null;

  // asset & requester context
  const assetReqs = all.filter(x => x.asset === r.asset && x.status !== 'DENIED' && !x.excluded);
  const yearSpend = assetReqs.filter(x => x.submittedAt?.startsWith(String(now.getFullYear())) && x.status !== 'SUBMITTED' && x.status !== 'UNDER_REVIEW').reduce((s, x) => s + x.amount, 0);
  const assetOpen = assetReqs.filter(x => x.status !== 'COMPLETED').length;
  const earlier = assetReqs.filter(x => x.id !== r.id).sort((a, b) => (b.submittedAt ?? '').localeCompare(a.submittedAt ?? '')).slice(0, 4);
  const mine = all.filter(x => (r.requesterUid ? x.requesterUid === r.requesterUid : x.requester === r.requester));
  const mineYear = mine.filter(x => x.submittedAt?.startsWith(String(now.getFullYear())));
  const avg = mine.length ? Math.round(mine.reduce((s, x) => s + x.amount, 0) / mine.length) : 0;
  const deniedCount = mine.filter(x => x.status === 'DENIED').length;
  const person = people.find(p => p.id === r.requesterUid) ?? people.find(p => p.name === r.requester);
  const first = r.requester.split(' ')[0];

  return (
    <div className="page">
      <div className="row" style={{ marginTop: -12, marginBottom: 14, justifyContent: 'flex-end', gap: 4 }}>
        {prevId ? <Link href={`/requests/${prevId}`} className="btn sm ghost icon" aria-label="Newer request">{I.chevUp}</Link> : <span className="btn sm ghost icon" aria-disabled="true">{I.chevUp}</span>}
        {nextId ? <Link href={`/requests/${nextId}`} className="btn sm ghost icon" aria-label="Older request">{I.chevDn}</Link> : <span className="btn sm ghost icon" aria-disabled="true">{I.chevDn}</span>}
      </div>

      <header className="ph">
        <div className="t">
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <Pill status={r.status} />
            {r.status === 'PAID' && (r.receipts?.length ?? 0) > 0 && <span className="pill receipts"><span className="dot" />{r.receipts!.length} receipt{r.receipts!.length === 1 ? '' : 's'} in</span>}
            {r.priority === 'high' && <span className="pill denied"><span className="dot" />High priority</span>}
            {r.excluded && <span className="pill neutral">Not counted in stats</span>}
            <span className="muted" style={{ fontSize: 13 }}>{shortAsset(asset?.name)} · requested by {r.requester}</span>
          </div>
          <h1>{r.title}</h1>
        </div>
        <DetailActions id={r.id} status={r.status} excluded={!!r.excluded} requesterFirst={first} />
      </header>

      <ol aria-label="Progress" className="stepper">
        {STAGES.map((s, i) => {
          const done = !denied && i < cur_i || (!denied && i === cur_i && s === 'COMPLETED');
          const current = !denied && i === cur_i && s !== 'COMPLETED';
          const at = reached[s];
          const meta = at ? `${stamp(at.ts)} · ${at.who.split(' ')[0]}` : 'Not yet';
          const isDeniedStep = denied && i === 1;
          return (
            <li key={s} className={'step' + (done || (denied && i === 0) ? ' done' : '') + (current ? ' current' : '') + (isDeniedStep ? ' denied' : '')}>
              <span className="name">
                <span className="marker" aria-hidden="true">
                  {(done || (denied && i === 0)) && <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>}
                  {isDeniedStep && <svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>}
                </span>
                {isDeniedStep ? 'Denied' : STAGE_NAMES[i]}
              </span>
              <span className="ts">
                {isDeniedStep ? (reached.DENIED ? `${stamp(reached.DENIED.ts)} · ${reached.DENIED.who.split(' ')[0]}` : 'Denied')
                  : current && s === 'SUBMITTED' ? 'Waiting for a decision'
                  : current && s === 'APPROVED' ? 'Waiting for payment'
                  : current && s === 'PAID' ? (got > 0 ? `${money(outstanding, cur)} to account for` : 'Waiting on receipts')
                  : current && s === 'RECEIPTS_SUBMITTED' ? 'Ready to complete'
                  : (done || (denied && i === 0)) ? meta : 'Not yet'}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="split">
        <div className="l">
          {dup && (
            <div className="callout warn">{I.alert}<span>This looks like <Link href={`/requests/${dup.id}`} style={{ fontWeight: 500 }}>{dup.id}</Link> ({dup.title}, {money(dup.amount, dup.currency)}). Same asset and a similar payee, amount or title. Check it isn&apos;t being paid twice.</span></div>
          )}

          <section className="card glass" aria-labelledby="det-h">
            <div className="card-h"><h2 id="det-h">Details</h2></div>
            <div className="dl">
              <div><span className="dt">Amount</span><span className="num" style={{ fontSize: 24, fontWeight: 600, letterSpacing: '-0.02em' }}>{money(r.amount, r.currency, { cents: true })}</span></div>
              <div><span className="dt">Pay to</span><span className="dd" style={{ fontWeight: 500 }}>{r.payee}</span></div>
              <div><span className="dt">Method</span><span className="dd"><PaymentDetails d={r.payeeDetails} /></span></div>
              <div><span className="dt">Due</span><span className="dd">{due.date}{pending && due.rel && <span className={due.late ? 'late' : 'muted'}> · {due.rel}</span>}</span></div>
              {r.paidRef && (
                <div><span className="dt">Transaction ID</span><span className="dd row" style={{ gap: 4 }}><span className="mono" style={{ fontSize: 13 }}>{r.paidRef}</span><CopyButton value={r.paidRef} label="transaction ID" /></span></div>
              )}
              <div><span className="dt">Submitted</span><span className="dd">{r.submittedAt ? stamp(r.submittedAt) : r.submitted}</span></div>
            </div>
            {(r.purpose || r.additionalDetails) && <div className="divider" style={{ margin: '18px 0 16px' }} />}
            {r.purpose && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span className="dt">Why it&apos;s needed</span>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: 'var(--ink-soft)', maxWidth: '68ch', whiteSpace: 'pre-wrap' }}>{r.purpose}</p>
              </div>
            )}
            {r.additionalDetails && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 14 }}>
                <span className="dt">More details</span>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: 'var(--ink-2)', whiteSpace: 'pre-wrap' }}>{r.additionalDetails}</p>
              </div>
            )}
          </section>

          {showReceipts && (
            <ReceiptsPanel
              id={r.id}
              currency={r.currency}
              amount={r.amount}
              receipts={r.receipts ?? []}
              outstanding={outstanding}
              canAdd={r.status === 'PAID' || r.status === 'RECEIPTS_SUBMITTED'}
            />
          )}

          <section className="card glass" aria-labelledby="files-h">
            <div className="card-h">
              <h2 id="files-h">Files</h2>
              <span className="sub">Quotes, invoices and photos</span>
            </div>
            <AttachmentsPanel id={r.id} existing={r.attachments} />
          </section>

          <section className="card glass" aria-labelledby="th-h">
            <div className="card-h">
              <h2 id="th-h">Conversation</h2>
              {org?.slackWebhook && <span className="right muted row" style={{ gap: 6, fontSize: 13 }}>{I.slack}Mirrored to {org.slackChannel || 'Slack'}</span>}
            </div>
            <Thread events={events} viewerName={user?.name} />
            <div style={{ marginTop: 16 }}>
              <Composer
                action={postComment.bind(null, r.id)}
                placeholder={`Reply to ${first}…`}
                note={`${first} sees this in the app${org?.slackWebhook ? ' and it is posted to Slack' : ''}. ⌘↵ to send.`}
              />
            </div>
          </section>
        </div>

        <aside className="r">
          <section className="card glass" aria-labelledby="as-h">
            <div className="card-h"><h2 id="as-h">Asset</h2></div>
            {asset ? (
              <>
                <div className="row" style={{ gap: 12, marginBottom: 14 }}>
                  <span className="ico-tile">{TYPE_ICON[asset.type] ?? I.package}</span>
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                    <Link href={`/requests?asset=${encodeURIComponent(asset.id)}&view=all`} style={{ fontWeight: 500, textDecoration: 'none' }}>{asset.name}</Link>
                    <span className="muted" style={{ fontSize: 13 }}>{asset.tag || asset.type}</span>
                  </span>
                </div>
                <div className="kv">
                  <span>Managers</span><span>{asset.managers.length ? asset.managers.join(', ') : 'All admins'}</span>
                  <span>Slack channel</span><span>{asset.slack ?? 'Org default'}</span>
                  <span>Open requests</span><span>{assetOpen}</span>
                  <span>Approved this year</span><span>{money(yearSpend, cur)}</span>
                </div>
              </>
            ) : <p className="muted" style={{ margin: 0 }}>This asset was removed.</p>}
          </section>

          <section className="card glass" aria-labelledby="rq-h">
            <div className="card-h"><h2 id="rq-h">Requester</h2></div>
            <div className="row" style={{ gap: 12, marginBottom: 14 }}>
              <Avatar name={r.requester} size={40} hue={person?.hue} />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                <span style={{ fontWeight: 500 }}>{r.requester}</span>
                <span className="muted" style={{ fontSize: 13 }}>{[person?.role, person?.depot].filter(Boolean).join(' · ') || 'Employee'}</span>
              </span>
            </div>
            <div className="kv">
              <span>Requests this year</span><span>{mineYear.length}</span>
              <span>Average amount</span><span>{money(avg, cur)}</span>
              <span>Denied</span><span>{deniedCount}</span>
            </div>
          </section>

          {earlier.length > 0 && (
            <section className="card glass" aria-labelledby="hist-h">
              <div className="card-h"><h2 id="hist-h">Earlier on this asset</h2></div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {earlier.map(h => (
                  <Link key={h.id} href={`/requests/${h.id}`} style={{ display: 'flex', gap: 10, padding: '9px 0', fontSize: 13.5, borderTop: '1px solid var(--line-3)', textDecoration: 'none', alignItems: 'baseline' }}>
                    <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{h.title}</span>
                    <span className="num" style={{ whiteSpace: 'nowrap' }}>{money(h.amount, h.currency)}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
