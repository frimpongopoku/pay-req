import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getDb } from '@/lib/db';
import { getSessionUser } from '@/lib/session';
import { getOrgCache } from '@/lib/db/cached';
import { MI } from '@/components/ui/icons';
import { STATUS_LABEL, relTime } from '@/lib/format';
import type { RequestEvent } from '@/lib/db/types';

function describe(e: RequestEvent, title: string): { head: string; body: string } {
  const who = e.who.split(' ')[0];
  switch (e.kind) {
    case 'comment': return { head: `${who} replied`, body: e.body };
    case 'reminder': return { head: 'Receipt reminder', body: `${title}. ${e.body.replace(/^Asked .*? for the receipts /, '')}` };
    case 'receipt': return { head: 'Receipt added', body: `${title} · ${e.body}` };
    case 'status':
      if (e.status === 'APPROVED') return { head: `${who} approved your request`, body: e.body ? `${title} · “${e.body}”` : title };
      if (e.status === 'PAID') return { head: 'You’ve been paid', body: `${title}. Add your receipts when you have them.` };
      if (e.status === 'DENIED') return { head: `${who} didn’t approve this`, body: e.body ? `${title} · “${e.body}”` : title };
      if (e.status === 'COMPLETED') return { head: 'Request closed', body: title };
      return { head: `Moved to ${STATUS_LABEL[e.status ?? 'SUBMITTED']}`, body: title };
    default: return { head: e.who, body: `${title} · ${e.body}` };
  }
}

export default async function MobileUpdatesPage() {
  const user = await getSessionUser();
  if (!user?.orgId) redirect('/m/pending');
  const all = await getOrgCache(user.orgId).listRequests();
  const mine = all.filter(r => r.requesterUid === user.id || r.requester === user.name);
  const title = Object.fromEntries(mine.map(r => [r.id, r.title]));
  const events = (await getDb().listEventsForRequests(mine.map(r => r.id), 60))
    .filter(e => e.kind !== 'created' && e.kind !== 'attach' && e.whoUid !== user.id && e.who !== user.name);
  const cutoff = Date.now() - 2 * 86400000;

  return (
    <>
      <h1 className="m-page-title">Updates</h1>
      {events.length === 0 ? (
        <div className="m-empty">
          <div className="ill">{MI.bell}</div>
          <h3>No updates yet</h3>
          <p>Approvals, payments and replies to your requests will show up here.</p>
        </div>
      ) : (
        <div className="m-feed">
          {events.map(e => {
            const d = describe(e, title[e.requestId] ?? e.requestId);
            const fresh = new Date(e.ts).getTime() > cutoff;
            return (
              <Link key={e.id} href={`/m/requests/${e.requestId}${e.kind === 'reminder' ? '?receipt=1' : ''}`}>
                <span className="dotc"><i className={fresh ? 'new' : ''} /></span>
                <span className="b">
                  <b>{d.head}</b>
                  <span>{d.body}</span>
                </span>
                <span className="ts">{relTime(e.ts)}</span>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
