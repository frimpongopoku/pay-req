import Link from 'next/link';
import { MPill } from '@/components/ui/Pill';
import { stageIndex, money, shortAsset } from '@/lib/format';
import type { Request } from '@/lib/db/types';

export function StagesMini({ r }: { r: Request }) {
  const n = r.status === 'DENIED' ? 1 : stageIndex(r.status) + 1;
  return (
    <span className={'stages-mini' + (r.status === 'DENIED' ? ' denied' : '')} aria-label={r.status === 'DENIED' ? 'Denied' : `Step ${n} of 5`}>
      {[0, 1, 2, 3, 4].map(i => <span key={i} className={'s' + (i < n ? ' done' : '')} />)}
    </span>
  );
}

const MINE_LABEL: Partial<Record<Request['status'], string>> = {
  SUBMITTED: 'Waiting for approval',
  UNDER_REVIEW: 'Waiting for approval',
};

export function ReqCard({ r, assetName }: { r: Request; assetName?: string }) {
  return (
    <Link href={`/m/requests/${r.id}`} className="m-req">
      <span className="top">
        <span className="l">
          <span className="ttl">{r.title}</span>
          <span className="sub">{shortAsset(assetName) || r.payee}</span>
        </span>
        <span className="amt">{money(r.amount, r.currency)}</span>
      </span>
      <span className="bot">
        {MINE_LABEL[r.status]
          ? <span className="m-pill submitted"><span className="dot" />{MINE_LABEL[r.status]}</span>
          : <MPill status={r.status} />}
        <StagesMini r={r} />
      </span>
    </Link>
  );
}
