import Link from 'next/link';
import { getSessionUser } from '@/lib/session';
import { getOrgCache } from '@/lib/db/cached';
import { I } from '@/components/ui/icons';
import { CreateAssetModal } from './_components/CreateAssetModal';
import { AssetMenu } from './_components/AssetMenu';
import { money } from '@/lib/format';
import type { AssetType } from '@/lib/db/types';

const TYPE_ICON: Record<AssetType, keyof typeof I> = {
  car: 'car', building: 'building', device: 'device', machine: 'machine', other: 'package',
};
const TYPE_LABEL: Record<AssetType, string> = {
  car: 'Vehicles', building: 'Buildings', device: 'Devices', machine: 'Machines', other: 'Other',
};

export default async function AssetsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const user = await getSessionUser();
  const cache = getOrgCache(user?.orgId ?? '');
  const [assets, requests, users, org] = await Promise.all([
    cache.listAssets(), cache.listRequests(), cache.listUsers(), cache.getOrg(),
  ]);
  const cur = org?.currency ?? 'GHS';
  const managers = users.filter(u => u.role === 'Manager').map(u => ({ id: u.id, name: u.name, role: u.role }));
  const now = new Date();
  const year = String(now.getFullYear());

  const stats = Object.fromEntries(assets.map(a => {
    const rs = requests.filter(r => r.asset === a.id);
    const open = rs.filter(r => !['COMPLETED', 'DENIED'].includes(r.status)).length;
    const spent = rs.filter(r => ['APPROVED', 'PAID', 'RECEIPTS_SUBMITTED', 'COMPLETED'].includes(r.status) && r.submittedAt?.startsWith(year));
    const last = rs.map(r => r.submittedAt ?? '').sort().pop();
    return [a.id, { open, spend: spent.reduce((s, r) => s + r.amount, 0), last }];
  }));
  const maxSpend = Math.max(1, ...Object.values(stats).map(s => s.spend));

  const types = (Object.keys(TYPE_LABEL) as AssetType[]).filter(t => assets.some(a => (a.type ?? 'other') === t));
  const type = types.includes(sp.type as AssetType) ? (sp.type as AssetType) : null;
  const shown = assets
    .filter(a => !type || (a.type ?? 'other') === type)
    .sort((a, b) => stats[b.id].spend - stats[a.id].spend);

  return (
    <div className="page">
      <header className="ph">
        <div className="t">
          <h1>Assets</h1>
          <p>{assets.length} asset{assets.length !== 1 ? 's' : ''}. Every request is filed against one, so spend adds up per vehicle, building or machine.</p>
        </div>
        <div className="acts"><CreateAssetModal managers={managers} /></div>
      </header>

      {assets.length === 0 ? (
        <div className="card glass">
          <div className="empty">
            <div className="ic-w">{I.package}</div>
            <b>No assets yet</b>
            <p>Assets are the things your team pays for: vehicles, buildings, devices, machines. Add the first one and requests can be filed against it.</p>
            <div style={{ marginTop: 6 }}><CreateAssetModal managers={managers} /></div>
          </div>
        </div>
      ) : (
        <>
          {types.length > 1 && (
            <nav className="tabs" aria-label="Asset type" style={{ marginBottom: 16 }}>
              <Link href="/assets" className={'tab' + (!type ? ' on' : '')} aria-current={!type ? 'page' : undefined}>All <b>{assets.length}</b></Link>
              {types.map(t => (
                <Link key={t} href={`/assets?type=${t}`} className={'tab' + (type === t ? ' on' : '')} aria-current={type === t ? 'page' : undefined}>
                  {TYPE_LABEL[t]} <b>{assets.filter(a => (a.type ?? 'other') === t).length}</b>
                </Link>
              ))}
            </nav>
          )}

          <div className="grid g-3">
            {shown.map(a => {
              const s = stats[a.id];
              return (
                <article key={a.id} className="acard">
                  <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
                    <span className="ico-tile">{I[TYPE_ICON[a.type ?? 'other']]}</span>
                    <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <Link href={`/requests?asset=${encodeURIComponent(a.id)}&view=all`} style={{ fontWeight: 500, textDecoration: 'none', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.name}</Link>
                      <span className="muted" style={{ fontSize: 13 }}>{[a.tag, a.managers.length ? a.managers.join(', ') : 'All admins'].filter(Boolean).join(' · ')}</span>
                    </div>
                    <AssetMenu asset={a} managers={managers} />
                  </div>

                  {(a.excluded || (a.tags?.length ?? 0) > 0) && (
                    <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                      {a.excluded && <span className="pill neutral">Not counted in stats</span>}
                      {a.tags?.map(t => <span key={t} className="tag">{t}</span>)}
                    </div>
                  )}

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div className="row" style={{ alignItems: 'baseline' }}>
                      <span className="num" style={{ fontSize: 18, fontWeight: 600, letterSpacing: '-0.015em' }}>{money(s.spend, cur)}</span>
                      <span className="muted" style={{ fontSize: 12.5, marginLeft: 6 }}>in {year}</span>
                      <span className="spacer" />
                      {s.open > 0
                        ? <Link href={`/requests?asset=${encodeURIComponent(a.id)}&view=all`} className="muted num" style={{ fontSize: 13 }}>{s.open} open</Link>
                        : <span className="muted" style={{ fontSize: 13 }}>Nothing open</span>}
                    </div>
                    <span className="meter" aria-hidden="true"><i style={{ width: `${s.spend ? Math.max(3, (s.spend / maxSpend) * 100) : 0}%` }} /></span>
                  </div>

                  <div className="row muted" style={{ fontSize: 12.5, gap: 6 }}>
                    {I.slack}<span className="mono">{a.slack ? `#${a.slack.replace(/^#/, '')}` : 'Default channel'}</span>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
