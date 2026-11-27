import { revalidatePath } from 'next/cache';
import { getDb } from '@/lib/db';
import { invalidateOrgCache } from '@/lib/db/cached';
import { notify, postText } from '@/lib/slack';
import { STATUS_LABEL, money } from '@/lib/format';
import type { Request, RequestStatus, User, Receipt } from '@/lib/db/types';

export const NEXT: Partial<Record<RequestStatus, RequestStatus>> = {
  SUBMITTED: 'APPROVED',
  UNDER_REVIEW: 'APPROVED',
  APPROVED: 'PAID',
  PAID: 'RECEIPTS_SUBMITTED',
  RECEIPTS_SUBMITTED: 'COMPLETED',
  COMPLETED: 'SUBMITTED',
  DENIED: 'SUBMITTED',
};

export const PREV: Partial<Record<RequestStatus, RequestStatus>> = {
  UNDER_REVIEW: 'SUBMITTED',
  APPROVED: 'SUBMITTED',
  PAID: 'APPROVED',
  RECEIPTS_SUBMITTED: 'PAID',
  COMPLETED: 'RECEIPTS_SUBMITTED',
};

export function isReviewer(user: User | null): user is User & { orgId: string } {
  return !!user?.orgId && (user.role === 'Admin' || user.role === 'Manager');
}

export function refresh(orgId: string, id?: string) {
  invalidateOrgCache(orgId);
  revalidatePath('/dashboard');
  revalidatePath('/requests');
  revalidatePath('/m');
  revalidatePath('/m/requests');
  revalidatePath('/m/updates');
  if (id) {
    revalidatePath(`/requests/${id}`);
    revalidatePath(`/m/requests/${id}`);
  }
}

const VERB: Partial<Record<RequestStatus, string>> = {
  APPROVED: 'approved',
  PAID: 'marked paid',
  RECEIPTS_SUBMITTED: 'marked receipts in for',
  COMPLETED: 'completed',
  DENIED: 'denied',
  SUBMITTED: 'reopened',
};

/** Move a request to `to`, write the timeline event, activity row and Slack notice. */
export async function transition(
  req: Request,
  to: RequestStatus,
  user: User & { orgId: string },
  opts: { note?: string; paidRef?: string; rewind?: boolean } = {},
) {
  const db = getDb();
  const patch: Partial<Request> = { status: to };
  if (to === 'PAID' && opts.paidRef !== undefined) patch.paidRef = opts.paidRef.trim() || undefined;
  await db.updateRequest(req.id, patch);

  const note = opts.note?.trim() ?? '';
  const ref = to === 'PAID' && opts.paidRef?.trim() ? opts.paidRef.trim() : '';
  await db.addRequestEvent({
    orgId: user.orgId, requestId: req.id, kind: 'status', status: to,
    who: user.name, whoUid: user.id,
    body: [opts.rewind ? 'Moved back' : '', note, ref ? `Ref ${ref}` : ''].filter(Boolean).join(' · '),
  });
  const verb = opts.rewind ? `moved back to ${STATUS_LABEL[to]}` : (VERB[to] ?? `moved to ${STATUS_LABEL[to]}`);
  await db.addActivity(user.orgId, {
    who: user.name,
    what: opts.rewind ? `moved ${req.id} back to ${STATUS_LABEL[to]}` : `${verb} ${req.id}`,
    tag: to === 'DENIED' ? 'deny' : opts.rewind ? 'rewind' : 'advance',
  });

  const asset = await db.getAsset(req.asset);
  await notify(user.orgId, to === 'RECEIPTS_SUBMITTED' ? 'receipt_submission' : 'status_change', {
    requestId: req.id, title: req.title, amount: req.amount, currency: req.currency,
    requester: req.requester, deadline: req.deadline, priority: req.priority,
    assetName: asset?.name ?? req.asset, assetSlack: asset?.slack,
    purpose: note || req.purpose, toStatus: to, prevStatus: req.status,
  });
}

export async function comment(req: Request, user: User & { orgId: string }, body: string) {
  const text = body.trim().slice(0, 2000);
  if (!text) return;
  await getDb().addRequestEvent({
    orgId: user.orgId, requestId: req.id, kind: 'comment', who: user.name, whoUid: user.id, body: text,
  });
  await postText(user.orgId, `*${user.name}* on ${req.id} (${req.title}): ${text}`, req.id);
}

export async function remind(req: Request, user: User & { orgId: string }) {
  const outstanding = Math.max(0, req.amount - receiptsTotal(req));
  const body = req.status === 'PAID'
    ? `Asked ${req.requester} for the receipts (${money(outstanding, req.currency)} still to account for)`
    : `Sent a reminder to ${req.requester}`;
  await getDb().addRequestEvent({
    orgId: user.orgId, requestId: req.id, kind: 'reminder', who: user.name, whoUid: user.id, body,
  });
  await postText(user.orgId, `Reminder for *${req.requester}*: please add the receipts for ${req.id} (${req.title}). ${money(outstanding, req.currency)} still to account for.`, req.id);
}

export function receiptsTotal(req: Request): number {
  return (req.receipts ?? []).reduce((s, r) => s + (Number.isFinite(r.amount) ? r.amount : 0), 0);
}

/**
 * Attach a receipt. When the receipts cover the paid amount, a PAID request moves
 * to "Receipts in" on its own so the approver only has to confirm it.
 */
export async function addReceipt(req: Request, user: User & { orgId: string }, r: Omit<Receipt, 'addedAt' | 'addedBy'>) {
  const db = getDb();
  const receipt: Receipt = { ...r, addedAt: new Date().toISOString(), addedBy: user.name };
  const receipts = [...(req.receipts ?? []), receipt];
  await db.updateRequest(req.id, { receipts });
  await db.addRequestEvent({
    orgId: user.orgId, requestId: req.id, kind: 'receipt', who: user.name, whoUid: user.id,
    body: `${receipt.label || 'Receipt'} · ${money(receipt.amount, req.currency)}`,
  });
  await db.addActivity(user.orgId, { who: user.name, what: `added a receipt to ${req.id}`, tag: 'attach' });
  const covered = receipts.reduce((s, x) => s + x.amount, 0) >= req.amount - 0.009;
  if (req.status === 'PAID' && covered) {
    await transition({ ...req, receipts }, 'RECEIPTS_SUBMITTED', user, { note: 'Receipts cover the full amount' });
  }
}
