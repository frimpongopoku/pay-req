import { getSessionUser } from '@/lib/session';
import { getOrgCache } from '@/lib/db/cached';
import { Avatar } from '@/components/ui/Avatar';
import { SignOutButton } from './_components/SignOutButton';
import { VersionStamp } from '@/components/ui/VersionStamp';
import { money } from '@/lib/format';

export default async function MobileProfilePage() {
  const user = await getSessionUser();
  const cache = getOrgCache(user?.orgId ?? '');
  const [all, org] = await Promise.all([cache.listRequests(), cache.getOrg()]);
  const cur = org?.currency ?? 'GHS';

  const mine = all.filter(r => r.requesterUid === user?.id || r.requester === user?.name);
  const open = mine.filter(r => !['COMPLETED', 'DENIED'].includes(r.status)).length;
  const paidOut = mine.filter(r => ['PAID', 'RECEIPTS_SUBMITTED', 'COMPLETED'].includes(r.status)).reduce((s, r) => s + r.amount, 0);

  return (
    <>
      <header className="m-header">
        <Avatar name={user?.name ?? '?'} size={56} hue={user?.hue} />
        <div className="greet">
          <h1 className="name" style={{ fontSize: 24 }}>{user?.name ?? 'Unknown'}</h1>
          <span className="hello">{[user?.role, user?.depot].filter(Boolean).join(' · ')}</span>
        </div>
      </header>

      <div className="m-quick" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        <div className="a"><span className="lbl">Requests</span><span className="v">{mine.length}</span></div>
        <div className="a"><span className="lbl">Open</span><span className="v">{open}</span></div>
        <div className="a"><span className="lbl">Paid out</span><span className="v" style={{ fontSize: 16 }}>{money(paidOut, cur)}</span></div>
      </div>

      <section className="m-card" aria-label="Account">
        <div className="kv">
          <span className="k">Email</span><span className="v">{user?.email}</span>
          <span className="k">Organization</span><span className="v">{org?.name ?? '—'}</span>
          <span className="k">Role</span><span className="v">{user?.role}</span>
        </div>
      </section>

      <section className="m-card">
        <p className="muted" style={{ margin: '0 0 14px', fontSize: 14, lineHeight: 1.5 }}>
          Questions about a payment? Reply on the request itself so your approver sees it in context.
        </p>
        <SignOutButton />
      </section>

      <div style={{ padding: '4px 0 16px', textAlign: 'center', fontSize: 12, color: 'var(--ink-3)' }}>
        <VersionStamp />
      </div>
    </>
  );
}
