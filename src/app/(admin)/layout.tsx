import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/session';
import { getOrgCache } from '@/lib/db/cached';
import { Sidebar } from '@/components/admin/Sidebar';
import { Topbar } from '@/components/admin/Topbar';
import { CommandPalette, type PaletteItem } from '@/components/admin/CommandPalette';
import { NavProgress } from '@/components/ui/NavProgress';
import { NEEDS_DECISION, STATUS_LABEL, money, shortAsset } from '@/lib/format';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();

  if (!user) redirect('/auth/signin');
  if (!user.orgId) redirect('/onboarding');
  if (user.role === 'Employee') redirect('/m');

  const cache = getOrgCache(user.orgId);
  const [org, requests, assets, people] = await Promise.all([
    cache.getOrg(), cache.listRequests(), cache.listAssets(), cache.listUsers(),
  ]);
  const orgName = org?.name ?? 'Your organization';
  const currency = org?.currency ?? 'GHS';
  const assetName = Object.fromEntries(assets.map(a => [a.id, shortAsset(a.name)]));
  const needsCount = requests.filter(r => !r.excluded && NEEDS_DECISION(r)).length;

  const recent = [...requests].sort((a, b) => (b.submittedAt ?? '').localeCompare(a.submittedAt ?? '')).slice(0, 400);
  const palette: PaletteItem[] = [
    ...recent.map(r => ({
      kind: 'request' as const, id: r.id, href: `/requests/${r.id}`,
      title: r.title, sub: `${r.requester} · ${assetName[r.asset] ?? ''}`,
      status: r.status, statusLabel: STATUS_LABEL[r.status], amount: money(r.amount, r.currency),
      keywords: `${r.id} ${r.payee} ${r.requester} ${assetName[r.asset] ?? ''}`,
    })),
    ...assets.map(a => ({
      kind: 'asset' as const, id: a.id, href: `/requests?asset=${encodeURIComponent(a.id)}&view=all`,
      title: a.name, sub: `${a.tag || a.type}`, keywords: `${a.tag} ${a.tags.join(' ')}`,
    })),
    ...people.map(p => ({
      kind: 'person' as const, id: p.id, href: `/requests?q=${encodeURIComponent(p.name)}&view=all`,
      title: p.name, sub: `${p.role} · ${p.email}`, keywords: p.email,
    })),
  ];

  return (
    <>
      <NavProgress />
      <div className="app">
        <Sidebar
          orgName={orgName}
          currency={currency}
          userName={user.name}
          userRole={user.role}
          userHue={user.hue}
          needsCount={needsCount}
        />
        <div className="main">
          <Topbar orgName={orgName} />
          {children}
        </div>
      </div>
      <CommandPalette items={palette} />
    </>
  );
}
