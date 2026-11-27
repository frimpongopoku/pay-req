import { Avatar } from '@/components/ui/Avatar';
import { STATUS_LABEL, stamp } from '@/lib/format';
import type { RequestEvent } from '@/lib/db/types';

function line(e: RequestEvent, viewerName?: string): string {
  const who = viewerName && e.who === viewerName ? 'You' : e.who;
  const extra = e.body ? ` · ${e.body}` : '';
  switch (e.kind) {
    case 'created': return `${who} submitted this request`;
    case 'receipt': return `${who} added a receipt${extra}`;
    case 'reminder': return `${who}: ${e.body}`;
    case 'attach': return `${who}: ${e.body.toLowerCase()}`;
    case 'status': {
      if (e.body.startsWith('Moved back')) return `${who} moved this back to ${STATUS_LABEL[e.status ?? 'SUBMITTED']}`;
      const note = e.body;
      switch (e.status) {
        case 'APPROVED': return `${who} approved this${note ? ` · “${note}”` : ''}`;
        case 'PAID': return `${who} marked this paid${note ? ` · ${note}` : ''}`;
        case 'DENIED': return `${who} denied this${note ? ` · “${note}”` : ''}`;
        case 'RECEIPTS_SUBMITTED': return `Receipts are in${note ? ` · ${note}` : ''}`;
        case 'COMPLETED': return `${who} marked this complete`;
        case 'SUBMITTED': return `${who} reopened this`;
        default: return `${who} moved this to ${STATUS_LABEL[e.status ?? 'SUBMITTED']}`;
      }
    }
    default: return `${who} ${e.body}`;
  }
}

/** Status changes as quiet one-liners, comments as messages, in time order. */
export function Thread({ events, viewerName, mobile = false }: { events: RequestEvent[]; viewerName?: string; mobile?: boolean }) {
  if (!events.length) {
    return <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>No updates yet. Comments and every change to this request will show up here.</p>;
  }
  return (
    <div className="thread">
      {events.map(e => e.kind === 'comment' ? (
        <div key={e.id} className="msg">
          <Avatar name={e.who} size={mobile ? 30 : 32} />
          <div className="b">
            <span className="h"><b>{viewerName && e.who === viewerName ? 'You' : e.who}</b><span className="num">{stamp(e.ts)}</span></span>
            <span className="x">{e.body}</span>
          </div>
        </div>
      ) : (
        <div key={e.id} className="ev">
          <span className="d"><i style={e.status === 'DENIED' ? { background: 'var(--st-den)' } : e.kind === 'reminder' ? { background: 'var(--warn)' } : undefined} /></span>
          <span className="t">{line(e, viewerName)}</span>
          <span className="ts">{stamp(e.ts)}</span>
        </div>
      ))}
    </div>
  );
}
