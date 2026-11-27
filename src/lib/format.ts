import type { Request, RequestStatus } from '@/lib/db/types';

export const STAGES: RequestStatus[] = ['SUBMITTED', 'APPROVED', 'PAID', 'RECEIPTS_SUBMITTED', 'COMPLETED'];
export const STAGE_NAMES = ['Submitted', 'Approved', 'Paid', 'Receipts in', 'Completed'];

export const STATUS_LABEL: Record<RequestStatus, string> = {
  SUBMITTED: 'Submitted',
  UNDER_REVIEW: 'Submitted',
  APPROVED: 'Approved',
  PAID: 'Paid',
  RECEIPTS_SUBMITTED: 'Receipts in',
  COMPLETED: 'Completed',
  DENIED: 'Denied',
};

export const OPEN = (r: Request) => r.status !== 'COMPLETED' && r.status !== 'DENIED';
export const NEEDS_DECISION = (r: Request) => r.status === 'SUBMITTED' || r.status === 'UNDER_REVIEW';

/** Index of the request's status in the 5-step lifecycle (denied counts as step 0). */
export function stageIndex(status: RequestStatus): number {
  if (status === 'UNDER_REVIEW') return 0;
  const i = STAGES.indexOf(status);
  return i < 0 ? 0 : i;
}

export function money(amount: number, currency: string, opts: { cents?: boolean } = {}): string {
  const n = amount.toLocaleString('en-US', {
    minimumFractionDigits: opts.cents ? 2 : 0,
    maximumFractionDigits: opts.cents ? 2 : (Number.isInteger(amount) ? 0 : 2),
  });
  return `${currency} ${n}`;
}

/**
 * Deadlines are stored as display strings like "Nov 28" (no year).
 * Resolve them to the nearest sensible date so we can sort and flag overdue ones.
 */
/**
 * Deadlines are stored as "May 15" with no year. A deadline is set when the request is
 * submitted, so it falls on or after the submission date: use that year, and roll into the
 * next year only when the date would land well before submission (e.g. "Jan 5" set in December).
 */
export function parseDeadline(deadline: string, ref: Date = new Date(), submittedAt?: string): Date | null {
  if (!deadline) return null;
  const direct = new Date(deadline);
  if (!isNaN(direct.getTime()) && /\d{4}/.test(deadline)) return direct;
  const anchor = submittedAt && !isNaN(Date.parse(submittedAt)) ? new Date(submittedAt) : null;
  const base = anchor ?? ref;
  const d = new Date(`${deadline} ${base.getFullYear()}`);
  if (isNaN(d.getTime())) return null;
  const month = 1000 * 60 * 60 * 24 * 31;
  if (anchor) {
    if (anchor.getTime() - d.getTime() > month) d.setFullYear(d.getFullYear() + 1);
  } else {
    // No submission date: pick the year that puts it nearest to today.
    const half = month * 6;
    if (d.getTime() - ref.getTime() > half) d.setFullYear(d.getFullYear() - 1);
    else if (ref.getTime() - d.getTime() > half) d.setFullYear(d.getFullYear() + 1);
  }
  return d;
}

function startOfDay(d: Date) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }

/** "30 May", or "30 May 2025" when it isn't this year. */
export function shortDate(d: Date, ref: Date = new Date()): string {
  return d.toLocaleDateString('en-GB', d.getFullYear() === ref.getFullYear()
    ? { day: 'numeric', month: 'short' }
    : { day: 'numeric', month: 'short', year: 'numeric' });
}

function span(days: number): string {
  if (days < 14) return `${days} day${days === 1 ? '' : 's'}`;
  if (days < 60) return `${Math.round(days / 7)} weeks`;
  const m = Math.round(days / 30.4);
  return m < 12 ? `${m} months` : `${Math.round(m / 12)} year${m < 18 ? '' : 's'}`;
}

/**
 * text: relative label ("Overdue 6 months", "Due today", "Due Mon", "Due 3 Dec")
 * date: the plain date ("30 May"), for columns that need one format
 * rel:  the relative part only when it adds something ("6 months overdue", "Due tomorrow"), else ''
 */
export function dueLabel(deadline: string, ref: Date = new Date(), submittedAt?: string): { text: string; date: string; rel: string; late: boolean; soon: boolean } {
  const d = parseDeadline(deadline, ref, submittedAt);
  if (!d) return { text: deadline ? `Due ${deadline}` : 'No deadline', date: deadline || '—', rel: '', late: false, soon: false };
  const date = shortDate(d, ref);
  const days = Math.round((startOfDay(d).getTime() - startOfDay(ref).getTime()) / 86400000);
  if (days < 0) return { text: `Overdue ${span(-days)}`, date, rel: `${span(-days)} overdue`, late: true, soon: false };
  if (days === 0) return { text: 'Due today', date, rel: 'Due today', late: false, soon: true };
  if (days === 1) return { text: 'Due tomorrow', date, rel: 'Due tomorrow', late: false, soon: true };
  if (days < 7) return { text: `Due ${d.toLocaleDateString('en-GB', { weekday: 'short' })}`, date, rel: `In ${days} days`, late: false, soon: false };
  return { text: `Due ${date}`, date, rel: '', late: false, soon: false };
}

export function isOverdue(r: Request, ref: Date = new Date()): boolean {
  if (!OPEN(r) || r.status === 'PAID' || r.status === 'RECEIPTS_SUBMITTED') return false;
  return dueLabel(r.deadline, ref, r.submittedAt).late;
}

export function relTime(iso: string | undefined, ref: Date = new Date()): string {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (isNaN(t)) return iso;
  const s = Math.max(0, Math.round((ref.getTime() - t) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60); if (m < 60) return `${m}m`;
  const h = Math.round(m / 60); if (h < 24) return `${h}h`;
  const d = Math.round(h / 24); if (d === 1) return 'Yesterday';
  if (d < 7) return `${d} days ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function daysSince(iso: string | undefined, ref: Date = new Date()): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (isNaN(t)) return null;
  return Math.floor((ref.getTime() - t) / 86400000);
}

export function stamp(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function greeting(d: Date = new Date()): string {
  const h = d.getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function shortAsset(name: string | undefined): string {
  return (name ?? '').split(' — ')[0];
}

/* ─── Duplicate check ───────────────────────────────────────────────────── */

const STOP = new Set(['the', 'a', 'an', 'and', 'for', 'of', 'to', 'on', 'in', 'with', 'x']);
function words(s: string): Set<string> {
  return new Set(s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !STOP.has(w)));
}

/**
 * Finds an earlier, non-denied request on the same asset that looks like this one:
 * same payee and amount within 10%, or titles sharing most of their words —
 * submitted in the 45 days before it.
 */
export function findLikelyDuplicate(r: Request, all: Request[]): Request | null {
  const t0 = r.submittedAt ? new Date(r.submittedAt).getTime() : NaN;
  const w0 = words(r.title);
  let best: { req: Request; score: number } | null = null;
  for (const o of all) {
    if (o.id === r.id || o.asset !== r.asset || o.status === 'DENIED') continue;
    const t1 = o.submittedAt ? new Date(o.submittedAt).getTime() : NaN;
    if (!isNaN(t0) && !isNaN(t1)) {
      const diff = t0 - t1;
      if (diff < 0 || diff > 45 * 86400000) continue;
    }
    const samePayee = !!r.payee && o.payee.trim().toLowerCase() === r.payee.trim().toLowerCase();
    const closeAmount = Math.abs(o.amount - r.amount) <= Math.max(r.amount, o.amount) * 0.1;
    const w1 = words(o.title);
    const shared = [...w0].filter(w => w1.has(w)).length;
    const overlap = w0.size && w1.size ? shared / Math.min(w0.size, w1.size) : 0;
    let score = 0;
    if (samePayee && closeAmount) score += 2;
    if (overlap >= 0.6) score += 1.5;
    if (closeAmount && overlap >= 0.4) score += 0.5;
    if (score >= 1.5 && (!best || score > best.score)) best = { req: o, score };
  }
  return best?.req ?? null;
}

/** Newest first by the moment it was submitted; ties fall back to the ID number. */
export function byNewest<T extends { id: string; submittedAt?: string; submitted?: string }>(a: T, b: T): number {
  const ta = a.submittedAt ? Date.parse(a.submittedAt) : 0;
  const tb = b.submittedAt ? Date.parse(b.submittedAt) : 0;
  if (tb !== ta) return tb - ta;
  return (parseInt(b.id.replace(/\D/g, ''), 10) || 0) - (parseInt(a.id.replace(/\D/g, ''), 10) || 0);
}
