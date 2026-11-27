'use server';
import { getDb } from '@/lib/db';
import { getSessionUser } from '@/lib/session';
import { refresh, comment, addReceipt as addReceiptOp } from '@/lib/request-ops';

type Result = { ok: true } | { ok: false; error: string };

/** Employees may only act on their own requests. */
async function loadOwn(id: string) {
  const user = await getSessionUser();
  if (!user?.orgId) return { error: 'Please sign in again.' } as const;
  const req = await getDb().getRequest(id);
  if (!req || req.orgId !== user.orgId) return { error: 'Request not found.' } as const;
  const mine = req.requesterUid ? req.requesterUid === user.id : req.requester === user.name;
  if (!mine && user.role === 'Employee') return { error: 'You can only update your own requests.' } as const;
  return { user: user as typeof user & { orgId: string }, req } as const;
}

export async function addMobileAttachments(requestId: string, urls: string[]) {
  if (!urls.length) return;
  const l = await loadOwn(requestId);
  if ('error' in l) return;
  const db = getDb();
  await db.updateRequest(requestId, { attachments: [...l.req.attachments, ...urls] });
  await db.addRequestEvent({
    orgId: l.user.orgId, requestId, kind: 'attach', who: l.user.name, whoUid: l.user.id,
    body: `Added ${urls.length} file${urls.length !== 1 ? 's' : ''}`,
  });
  refresh(l.user.orgId, requestId);
}

export async function addMyReceipt(id: string, receipt: { url: string; amount: number; label: string }): Promise<Result> {
  const l = await loadOwn(id);
  if ('error' in l) return { ok: false, error: l.error! };
  if (l.req.status !== 'PAID' && l.req.status !== 'RECEIPTS_SUBMITTED') return { ok: false, error: 'Receipts can be added once the request is paid.' };
  if (!receipt.url || !Number.isFinite(receipt.amount) || receipt.amount < 0) return { ok: false, error: 'Add the photo and the amount on it.' };
  await addReceiptOp(l.req, l.user, { url: receipt.url, amount: receipt.amount, label: receipt.label.trim().slice(0, 80) });
  refresh(l.user.orgId, id);
  return { ok: true };
}

export async function postMyComment(id: string, body: string): Promise<Result> {
  const l = await loadOwn(id);
  if ('error' in l) return { ok: false, error: l.error! };
  if (!body.trim()) return { ok: false, error: 'Write something first.' };
  await comment(l.req, l.user, body);
  refresh(l.user.orgId, id);
  return { ok: true };
}
