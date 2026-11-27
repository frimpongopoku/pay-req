import { Suspense } from 'react';
import { getSessionUser } from '@/lib/session';
import { getOrgCache } from '@/lib/db/cached';
import { RequestsTable, type RowMeta, type ViewId } from './_components/RequestsTable';
import { dueLabel, findLikelyDuplicate, NEEDS_DECISION } from '@/lib/format';
import { receiptsTotal } from '@/lib/request-ops';

const VIEW_IDS: ViewId[] = ['decide', 'pay', 'receipts', 'overdue', 'done', 'denied', 'all'];

export default async function RequestsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const user = await getSessionUser();
  const cache = getOrgCache(user?.orgId ?? '');
  const [requests, assets] = await Promise.all([cache.listRequests(), cache.listAssets()]);
  const assetMap = Object.fromEntries(assets.map(a => [a.id, a]));

  const now = new Date();
  const meta: Record<string, RowMeta> = {};
  for (const r of requests) {
    const d = dueLabel(r.deadline, now, r.submittedAt);
    // The deadline only matters until the money goes out.
    const pending = NEEDS_DECISION(r) || r.status === 'APPROVED';
    const dup = pending ? findLikelyDuplicate(r, requests) : null;
    meta[r.id] = { due: d.date, rel: pending ? d.rel : '', late: pending && d.late, soon: pending && d.soon, live: pending, dup: dup?.id, got: receiptsTotal(r) };
  }

  const asked = sp.view as ViewId | undefined;
  const initialView: ViewId = asked && VIEW_IDS.includes(asked)
    ? asked
    : requests.some(NEEDS_DECISION) ? 'decide' : 'all';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, background: 'var(--surface)', borderRadius: '0 0 14px 14px' }}>
      <Suspense>
        <RequestsTable requests={requests} assetMap={assetMap} meta={meta} initialView={initialView} />
      </Suspense>
    </div>
  );
}
