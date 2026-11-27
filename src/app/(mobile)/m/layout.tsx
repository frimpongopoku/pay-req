import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/session';
import { getDb } from '@/lib/db';
import { getOrgCache } from '@/lib/db/cached';
import { NavProgress } from '@/components/ui/NavProgress';
import { TabBar } from '@/components/mobile/TabBar';

export default async function MobileLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect('/auth/signin');

  // No org yet — render bare so /m/pending can show its own full-screen UI
  // without causing an infinite redirect loop.
  if (!user.orgId) return <>{children}</>;

  // Show a dot on Updates when someone else touched one of my requests in the last two days.
  const all = await getOrgCache(user.orgId).listRequests();
  const mineIds = all.filter(r => r.requesterUid === user.id || r.requester === user.name).map(r => r.id);
  const recent = mineIds.length ? await getDb().listEventsForRequests(mineIds, 10).catch(() => []) : [];
  const cutoff = Date.now() - 2 * 86400000;
  const hasUpdates = recent.some(e => e.whoUid !== user.id && e.who !== user.name && new Date(e.ts).getTime() > cutoff);

  return (
    <div className="mobile-shell">
      <NavProgress />
      <div className="m-body">
        <main className="m-content">{children}</main>
      </div>
      <TabBar hasUpdates={hasUpdates} />
    </div>
  );
}
