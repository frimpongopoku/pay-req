'use server';
import { getDb } from '@/lib/db';
import { getSessionUser } from '@/lib/session';
import { NEXT, PREV, isReviewer, refresh, transition, comment, remind, addReceipt as addReceiptOp } from '@/lib/request-ops';
import type { RequestStatus } from '@/lib/db';

type Result = { ok: true } | { ok: false; error: string };

async function load(id: string) {
  const user = await getSessionUser();
  if (!isReviewer(user)) return { error: 'Only admins and managers can do this.' } as const;
  const req = await getDb().getRequest(id);
  if (!req || req.orgId !== user.orgId) return { error: 'Request not found.' } as const;
  return { user, req } as const;
}

/** Move a request one step forward. `expected` guards against acting on a stale screen. */
export async function advanceStatus(
  id: string,
  expected: RequestStatus,
  opts: { note?: string; paidRef?: string } = {},
): Promise<Result> {
  const l = await load(id);
  if ('error' in l) return { ok: false, error: l.error! };
  if (l.req.status !== expected) return { ok: false, error: 'This request changed since you opened it. Refresh to see the latest.' };
  const next = NEXT[l.req.status];
  if (!next) return { ok: false, error: 'Nothing to move to.' };
  await transition(l.req, next, l.user, opts);
  refresh(l.user.orgId, id);
  return { ok: true };
}

export async function rewindStatus(id: string, expected: RequestStatus): Promise<Result> {
  const l = await load(id);
  if ('error' in l) return { ok: false, error: l.error! };
  if (l.req.status !== expected) return { ok: false, error: 'This request changed since you opened it.' };
  const prev = PREV[l.req.status];
  if (!prev) return { ok: false, error: 'Already at the first step.' };
  await transition(l.req, prev, l.user, { rewind: true });
  refresh(l.user.orgId, id);
  return { ok: true };
}

export async function denyRequest(id: string, reason = ''): Promise<Result> {
  const l = await load(id);
  if ('error' in l) return { ok: false, error: l.error! };
  if (l.req.status === 'DENIED' || l.req.status === 'COMPLETED') return { ok: false, error: 'This request is already closed.' };
  await transition(l.req, 'DENIED', l.user, { note: reason });
  refresh(l.user.orgId, id);
  return { ok: true };
}

/** Approve or deny several submitted requests at once. Skips any that are no longer waiting. */
export async function bulkDecide(ids: string[], decision: 'approve' | 'deny', note = ''): Promise<{ ok: boolean; done: number; skipped: number; error?: string }> {
  const user = await getSessionUser();
  if (!isReviewer(user)) return { ok: false, done: 0, skipped: ids.length, error: 'Only admins and managers can do this.' };
  const db = getDb();
  let done = 0;
  for (const id of ids.slice(0, 100)) {
    const req = await db.getRequest(id);
    if (!req || req.orgId !== user.orgId || (req.status !== 'SUBMITTED' && req.status !== 'UNDER_REVIEW')) continue;
    await transition(req, decision === 'approve' ? 'APPROVED' : 'DENIED', user, { note });
    done++;
  }
  refresh(user.orgId);
  return { ok: true, done, skipped: ids.length - done };
}

export async function toggleExcluded(id: string, currentlyExcluded: boolean) {
  const l = await load(id);
  if ('error' in l) return;
  const next = !currentlyExcluded;
  await getDb().updateRequest(id, { excluded: next });
  await getDb().addActivity(l.user.orgId, { who: l.user.name, what: `${next ? 'excluded' : 'included'} ${id} ${next ? 'from' : 'in'} stats`, tag: next ? 'deny' : 'advance' });
  refresh(l.user.orgId, id);
}

export async function addAttachments(id: string, urls: string[]) {
  if (!urls.length) return;
  const l = await load(id);
  if ('error' in l) return;
  const db = getDb();
  await db.updateRequest(id, { attachments: [...l.req.attachments, ...urls] });
  await db.addRequestEvent({
    orgId: l.user.orgId, requestId: id, kind: 'attach', who: l.user.name, whoUid: l.user.id,
    body: `Added ${urls.length} file${urls.length !== 1 ? 's' : ''}`,
  });
  await db.addActivity(l.user.orgId, { who: l.user.name, what: `added ${urls.length} file${urls.length !== 1 ? 's' : ''} to ${id}`, tag: 'attach' });
  refresh(l.user.orgId, id);
}

export async function postComment(id: string, body: string): Promise<Result> {
  const l = await load(id);
  if ('error' in l) return { ok: false, error: l.error! };
  if (!body.trim()) return { ok: false, error: 'Write something first.' };
  await comment(l.req, l.user, body);
  refresh(l.user.orgId, id);
  return { ok: true };
}

export async function sendReminder(id: string): Promise<Result> {
  const l = await load(id);
  if ('error' in l) return { ok: false, error: l.error! };
  await remind(l.req, l.user);
  refresh(l.user.orgId, id);
  return { ok: true };
}

export async function remindMany(ids: string[]): Promise<{ ok: boolean; done: number }> {
  const user = await getSessionUser();
  if (!isReviewer(user)) return { ok: false, done: 0 };
  let done = 0;
  for (const id of ids.slice(0, 50)) {
    const req = await getDb().getRequest(id);
    if (!req || req.orgId !== user.orgId || req.status !== 'PAID') continue;
    await remind(req, user);
    done++;
  }
  refresh(user.orgId);
  return { ok: true, done };
}

export async function addReceipt(id: string, receipt: { url: string; amount: number; label: string }): Promise<Result> {
  const l = await load(id);
  if ('error' in l) return { ok: false, error: l.error! };
  if (!receipt.url || !Number.isFinite(receipt.amount) || receipt.amount < 0) return { ok: false, error: 'Add the file and the amount on it.' };
  await addReceiptOp(l.req, l.user, { url: receipt.url, amount: receipt.amount, label: receipt.label.trim().slice(0, 80) });
  refresh(l.user.orgId, id);
  return { ok: true };
}
