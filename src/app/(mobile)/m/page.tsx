import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getSessionUser } from '@/lib/session';
import { getOrgCache } from '@/lib/db/cached';
import { MI } from '@/components/ui/icons';
import { Avatar } from '@/components/ui/Avatar';
import { ReqCard } from '@/components/mobile/ReqCard';
import { OPEN, money, shortAsset, dueLabel } from '@/lib/format';
import { receiptsTotal } from '@/lib/request-ops';

export default async function MobileHomePage() {
  const user = await getSessionUser();
  if (!user?.orgId) redirect('/m/pending');
  const cache = getOrgCache(user.orgId);
  const [all, assets, org] = await Promise.all([cache.listRequests(), cache.listAssets(), cache.getOrg()]);
  const cur = org?.currency ?? 'GHS';
  const assetName = Object.fromEntries(assets.map(a => [a.id, a.name]));
  const now = new Date();

  const mine = all
    .filter(r => r.requesterUid === user.id || r.requester === user.name)
    .sort((a, b) => (b.submittedAt ?? b.submitted).localeCompare(a.submittedAt ?? a.submitted));
  const open = mine.filter(OPEN);
  const needsReceipt = mine.find(r => r.status === 'PAID');
  const latestDenied = mine.find(r => r.status === 'DENIED' && r.submittedAt && now.getTime() - new Date(r.submittedAt).getTime() < 14 * 86400000);

  const thisMonth = mine.filter(r => {
    if (!r.submittedAt || !['PAID', 'RECEIPTS_SUBMITTED', 'COMPLETED'].includes(r.status)) return false;
    const d = new Date(r.submittedAt);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  }).reduce((s, r) => s + r.amount, 0);

  const firstName = user.name.split(' ')[0];

  let hero: React.ReactNode;
  if (needsReceipt) {
    const left = Math.max(0, needsReceipt.amount - receiptsTotal(needsReceipt));
    hero = (
      <section className="m-hero" aria-label="Needs you">
        <span className="lab"><i />Needs you</span>
        <div>
          <div className="title">Add the receipt for {needsReceipt.title}</div>
          <div className="sub">{money(left, needsReceipt.currency)} still to account for · {shortAsset(assetName[needsReceipt.asset])}</div>
        </div>
        <Link href={`/m/requests/${needsReceipt.id}?receipt=1`} className="go">{MI.cam}Snap receipt</Link>
      </section>
    );
  } else if (latestDenied) {
    hero = (
      <section className="m-hero" aria-label="Recent decision">
        <span className="lab"><i />Not approved</span>
        <div>
          <div className="title">{latestDenied.title}</div>
          <div className="sub">See the reason, then submit it again if it still needs doing.</div>
        </div>
        <Link href={`/m/requests/${latestDenied.id}`} className="go">See why</Link>
      </section>
    );
  } else if (open[0]) {
    const r = open[0];
    const due = dueLabel(r.deadline, now, r.submittedAt);
    hero = (
      <Link href={`/m/requests/${r.id}`} className="m-hero" aria-label="Latest request">
        <span className="lab calm"><i />{r.status === 'APPROVED' ? 'Approved, payment on the way' : 'Waiting for approval'}</span>
        <div>
          <div className="title">{r.title}</div>
          <div className="sub">{money(r.amount, r.currency)} · {shortAsset(assetName[r.asset])} · {due.text.toLowerCase()}</div>
        </div>
      </Link>
    );
  } else {
    hero = (
      <section className="m-hero" aria-label="All clear">
        <span className="lab calm"><i />All clear</span>
        <div>
          <div className="title">Nothing waiting on you</div>
          <div className="sub">Need to pay for a repair, part or service? Send a request and you’ll see every step here.</div>
        </div>
        <Link href="/m/create" className="go">{MI.plus}New request</Link>
      </section>
    );
  }

  return (
    <>
      <header className="m-header">
        <div className="greet">
          <span className="hello">{org?.name ?? 'PayReq'}</span>
          <h1 className="name">Hi, {firstName}</h1>
        </div>
        <Link href="/m/profile" aria-label="Your profile" style={{ textDecoration: 'none' }}>
          <Avatar name={user.name} size={44} hue={user.hue} />
        </Link>
      </header>

      {hero}

      {open.length > 0 && (
        <>
          <div className="m-sec">
            <h2>In progress</h2>
            <Link href="/m/requests" className="more">See all</Link>
          </div>
          <div className="m-list">
            {open.slice(0, 4).map(r => <ReqCard key={r.id} r={r} assetName={assetName[r.asset]} />)}
          </div>
        </>
      )}

      {mine.length > 0 && (
        <div className="m-quick" aria-label="This month">
          <div className="a"><span className="lbl">Paid to you this month</span><span className="v">{money(thisMonth, cur)}</span></div>
          <Link href="/m/requests" className="a"><span className="lbl">Requests so far</span><span className="v">{mine.length}</span></Link>
        </div>
      )}

      {mine.length === 0 && (
        <p className="muted" style={{ margin: '0 20px', fontSize: 14, lineHeight: 1.5 }}>
          Tap <b style={{ color: 'var(--ink)' }}>+</b> below whenever you need to pay for something for one of {org?.name ?? 'your company'}’s assets.
        </p>
      )}
    </>
  );
}
