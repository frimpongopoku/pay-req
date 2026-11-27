import Link from 'next/link';
import { getDb } from '@/lib/db';
import { getSessionUser } from '@/lib/session';
import { getOrgCache } from '@/lib/db/cached';
import { Avatar } from '@/components/ui/Avatar';
import { I } from '@/components/ui/icons';
import { DecisionQueue, type QueueItem } from '@/components/requests/DecisionQueue';
import { ReceiptsQueue, type ReceiptItem } from '@/components/requests/ReceiptsQueue';
import {
  NEEDS_DECISION, money, dueLabel, daysSince, greeting, shortAsset, findLikelyDuplicate, byNewest, relTime,
} from '@/lib/format';
import { receiptsTotal } from '@/lib/request-ops';

export default async function DashboardPage() {
  const user = await getSessionUser();
  const orgId = user?.orgId ?? '';
  const cache = getOrgCache(orgId);
  const [requests, assets, activity, org] = await Promise.all([
    cache.listRequests(), cache.listAssets(), cache.listActivity(8), cache.getOrg(),
  ]);
  const cur = org?.currency ?? 'GHS';
  const now = new Date();

  const assetMap = Object.fromEntries(assets.map(a => [a.id, a]));
  const liveAssetIds = new Set(assets.filter(a => !a.excluded).map(a => a.id));
  const active = requests.filter(r => !r.excluded && liveAssetIds.has(r.asset));

  // ── Waiting for a decision, newest first (same order as every list) ──
  const deciding = active.filter(NEEDS_DECISION).sort(byNewest);
  const decideSum = deciding.reduce((s, r) => s + r.amount, 0);
  const oldestWait = Math.max(0, ...deciding.map(r => daysSince(r.submittedAt, now) ?? 0));
  const queue: QueueItem[] = deciding.slice(0, 6).map(r => {
    const due = dueLabel(r.deadline, now, r.submittedAt);
    const dup = findLikelyDuplicate(r, requests);
    return {
      id: r.id, title: r.title, requester: r.requester, status: r.status,
      assetName: shortAsset(assetMap[r.asset]?.name), amount: money(r.amount, r.currency),
      due: due.text, late: due.late || due.soon, when: r.submittedAt ? relTime(r.submittedAt) : r.submitted,
      flag: dup ? `Looks like ${dup.id}` : r.priority === 'high' ? 'High priority' : undefined,
    };
  });

  // ── Approved, not paid ──
  const toPay = active.filter(r => r.status === 'APPROVED');
  const toPaySum = toPay.reduce((s, r) => s + r.amount, 0);

  // ── Paid, receipts missing — age from the "paid" event ──
  const paid = active.filter(r => r.status === 'PAID'); // already newest first
  const paidEvents = paid.length ? await getDb().listEventsForRequests(paid.map(r => r.id), 200) : [];
  const paidAt: Record<string, string> = {};
  for (const e of paidEvents) if (e.kind === 'status' && e.status === 'PAID' && !paidAt[e.requestId]) paidAt[e.requestId] = e.ts;
  const receipts: ReceiptItem[] = paid
    .map(r => {
      const days = daysSince(paidAt[r.id], now);
      const got = receiptsTotal(r);
      const age = got > 0
        ? `${money(Math.max(0, r.amount - got), r.currency)} left`
        : days === null ? 'Paid' : days === 0 ? 'Paid today' : `Paid ${days} day${days === 1 ? '' : 's'} ago`;
      return { id: r.id, title: r.title, requester: r.requester, amount: money(r.amount, r.currency), age, stale: (days ?? 0) >= 7 };
    });
  const oldestPaid = Math.max(0, ...paid.map(r => daysSince(paidAt[r.id], now) ?? 0));

  // ── Spend by month (approved or further), last 6 months ──
  const spendStatuses = new Set(['APPROVED', 'PAID', 'RECEIPTS_SUBMITTED', 'COMPLETED']);
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
    return { key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleDateString('en-GB', { month: 'short' }), total: 0 };
  });
  const monthIdx = Object.fromEntries(months.map((m, i) => [m.key, i]));
  for (const r of active) {
    if (!spendStatuses.has(r.status) || !r.submittedAt) continue;
    const d = new Date(r.submittedAt);
    const i = monthIdx[`${d.getFullYear()}-${d.getMonth()}`];
    if (i !== undefined) months[i].total += r.amount;
  }
  const thisMonth = months[5].total;
  const lastMonth = months[4].total;
  const change = lastMonth > 0 ? Math.round(((thisMonth - lastMonth) / lastMonth) * 100) : null;
  const maxMonth = Math.max(1, ...months.map(m => m.total));
  const monthName = now.toLocaleDateString('en-GB', { month: 'long' });

  // ── Busiest assets this month ──
  const byAsset: Record<string, number> = {};
  for (const r of active) {
    if (!spendStatuses.has(r.status) || !r.submittedAt) continue;
    const d = new Date(r.submittedAt);
    if (d.getMonth() !== now.getMonth() || d.getFullYear() !== now.getFullYear()) continue;
    byAsset[r.asset] = (byAsset[r.asset] ?? 0) + r.amount;
  }
  const topAssets = Object.entries(byAsset).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const topMax = topAssets[0]?.[1] ?? 1;

  const firstName = user?.name.split(' ')[0] ?? '';
  const dateLine = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="page">
      <header className="ph">
        <div className="t">
          <span className="eyebrow">{dateLine}</span>
          <h1>{greeting(now)}{firstName ? `, ${firstName}` : ''}</h1>
          <p>
            {deciding.length === 0
              ? 'Nothing is waiting on you right now.'
              : <>{deciding.length} request{deciding.length === 1 ? ' is' : 's are'} waiting on you, worth <b className="num" style={{ fontWeight: 500, color: 'var(--ink)' }}>{money(decideSum, cur)}</b>.{oldestWait > 0 && ` The oldest has waited ${oldestWait} day${oldestWait === 1 ? '' : 's'}.`}</>}
          </p>
        </div>
      </header>

      <section aria-label="Summary" className="statband">
        <Link href="/requests?view=decide">
          <span className="l">Waiting for a decision</span>
          <span className="v">{deciding.length}</span>
          <span className="s">{money(decideSum, cur)}</span>
        </Link>
        <Link href="/requests?view=pay">
          <span className="l">Approved, not yet paid</span>
          <span className="v">{toPay.length}</span>
          <span className="s">{money(toPaySum, cur)}</span>
        </Link>
        <Link href="/requests?view=receipts">
          <span className="l">Paid, receipts missing</span>
          <span className="v">{paid.length}</span>
          <span className={'s' + (oldestPaid >= 7 ? ' late' : '')}>
            {paid.length === 0 ? 'All accounted for' : <>{oldestPaid >= 7 && I.clock}Oldest paid {oldestPaid === 0 ? 'today' : `${oldestPaid} day${oldestPaid === 1 ? '' : 's'} ago`}</>}
          </span>
        </Link>
        <div style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
            <span className="l">Approved in {monthName}</span>
            <span className="v">{money(thisMonth, cur)}</span>
            <span className="s">{change === null ? 'No spend last month' : change === 0 ? 'Same as last month' : `${Math.abs(change)}% ${change > 0 ? 'more' : 'less'} than last month`}</span>
          </div>
          <svg role="img" aria-label={`Approved spend by month: ${months.map(m => `${m.label} ${money(m.total, cur)}`).join(', ')}`} width="84" height="44" viewBox="0 0 84 44" style={{ flex: 'none' }}>
            {months.map((m, i) => {
              const h = Math.max(2, Math.round((m.total / maxMonth) * 44));
              return (
                <rect key={m.key} x={i * 14.8} y={44 - h} width="10" height={h} rx="2" fill={i === 5 ? '#0E7A5A' : '#CDE3D8'}>
                  <title>{`${m.label}: ${money(m.total, cur)}`}</title>
                </rect>
              );
            })}
          </svg>
        </div>
      </section>

      <div className="split">
        <section className="l" aria-labelledby="queue-h">
          <div className="card glass flush">
            <div className="card-bar">
              <h2 id="queue-h">Needs your decision</h2>
              <span className="muted num" style={{ fontSize: 13 }}>{deciding.length}</span>
              <span className="spacer" />
              <Link href="/requests?view=decide" className="btn sm ghost">Open queue{I.chevR}</Link>
            </div>
            <DecisionQueue items={queue} total={deciding.length} />
          </div>

          {receipts.length > 0 && <ReceiptsQueue items={receipts.slice(0, 6)} />}
        </section>

        <aside className="r">
          <section className="card glass" aria-labelledby="assets-h">
            <div className="card-h">
              <h2 id="assets-h">Busiest assets in {monthName}</h2>
              <span className="right"><Link href="/assets" className="muted" style={{ fontSize: 13, textDecoration: 'none' }}>All assets</Link></span>
            </div>
            {topAssets.length === 0 ? (
              <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>No approved spend yet this month.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {topAssets.map(([id, total]) => (
                  <Link key={id} href={`/requests?asset=${encodeURIComponent(id)}&view=all`} style={{ display: 'flex', flexDirection: 'column', gap: 7, textDecoration: 'none' }}>
                    <span style={{ display: 'flex', gap: 8, fontSize: 13.5, alignItems: 'baseline' }}>
                      <span style={{ flex: 1, minWidth: 0, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{shortAsset(assetMap[id]?.name) || id}</span>
                      <span className="num" style={{ color: 'var(--ink-2)', fontSize: 13 }}>{money(total, cur)}</span>
                    </span>
                    <span className="meter"><i style={{ width: `${Math.max(3, (total / topMax) * 100)}%` }} /></span>
                  </Link>
                ))}
              </div>
            )}
          </section>

          <section className="card glass" aria-labelledby="act-h">
            <div className="card-h"><h2 id="act-h">Activity</h2></div>
            {activity.length === 0 ? (
              <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>Approvals, payments and receipts will show up here.</p>
            ) : (
              <div className="feed">
                {activity.map(a => (
                  <div key={a.id} className="item">
                    <Avatar name={a.who} size={24} hue={a.avHue} />
                    <div className="body"><b>{a.who}</b> {a.what}</div>
                    <div className="ts">{a.ts.replace(' min ago', 'm').replace(' h ago', 'h')}</div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
