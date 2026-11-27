'use client';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { I, MI } from '@/components/ui/icons';

type Result = { ok: true } | { ok: false; error: string };

interface Props {
  currency: string;
  outstanding: number;
  action: (r: { url: string; amount: number; label: string }) => Promise<Result>;
  variant?: 'desktop' | 'mobile';
  onCancel?: () => void;
}

/** Photo or PDF of a receipt plus the amount on it. Uploads on save, not on pick. */
export function ReceiptForm({ currency, outstanding, action, variant = 'desktop', onCancel }: Props) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [amount, setAmount] = useState(outstanding > 0 ? String(outstanding) : '');
  const [label, setLabel] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function pick(f: File | undefined) {
    if (!f) return;
    setFile(f);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(f.type.startsWith('image/') ? URL.createObjectURL(f) : null);
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    const n = parseFloat(amount.replace(/,/g, ''));
    if (!file) { setErr('Add a photo or PDF of the receipt.'); return; }
    if (!Number.isFinite(n) || n < 0) { setErr('Enter the amount shown on the receipt.'); return; }
    setErr(null);
    start(async () => {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/attachments/upload', { method: 'POST', body: fd }).then(r => r.json()).catch(() => ({ error: 'Upload failed. Check your connection.' }));
      if (res.error || !res.url) { setErr(res.error ?? 'Upload failed.'); return; }
      const out = await action({ url: res.url, amount: n, label });
      if (!out.ok) { setErr(out.error); return; }
      setFile(null); setPreview(null); setLabel(''); setAmount('');
      router.refresh();
      onCancel?.();
    });
  }

  const m = variant === 'mobile';

  return (
    <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: m ? 14 : 12 }}>
      <input
        ref={input}
        type="file"
        accept="image/*,application/pdf"
        capture={m ? 'environment' : undefined}
        className="sr-only"
        id="rcpt-file"
        onChange={e => pick(e.target.files?.[0])}
      />
      <label
        htmlFor="rcpt-file"
        style={{
          display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer',
          border: file ? '1px solid var(--line-1)' : '1px dashed #D6D4CD', borderRadius: m ? 14 : 10,
          padding: 12, minHeight: m ? 72 : 60, background: 'var(--surface)',
        }}
      >
        <span style={{ width: 48, height: 48, borderRadius: 9, background: 'var(--surface-3)', display: 'grid', placeItems: 'center', overflow: 'hidden', flex: 'none', color: 'var(--ink-2)' }}>
          {preview ? <img src={preview} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (m ? MI.cam : I.cam)}
        </span>
        <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
          <span style={{ fontSize: m ? 15 : 14, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {file ? file.name : m ? 'Take a photo of the receipt' : 'Choose a photo or PDF'}
          </span>
          <span className="muted" style={{ fontSize: 13 }}>{file ? 'Tap to change' : 'JPG, PNG or PDF, up to 20 MB'}</span>
        </span>
      </label>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <div className="field" style={{ flex: '1 1 140px' }}>
          <label htmlFor="rcpt-amt" style={m ? { fontSize: 14 } : undefined}>Amount on receipt ({currency})</label>
          <input id="rcpt-amt" inputMode="decimal" className="num" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00" style={m ? { minHeight: 52, fontSize: 16, borderRadius: 12 } : undefined} />
        </div>
        <div className="field" style={{ flex: '2 1 180px' }}>
          <label htmlFor="rcpt-lbl" style={m ? { fontSize: 14 } : undefined}>What is it for? (optional)</label>
          <input id="rcpt-lbl" value={label} onChange={e => setLabel(e.target.value)} placeholder="e.g. Parts" style={m ? { minHeight: 52, fontSize: 16, borderRadius: 12 } : undefined} />
        </div>
      </div>

      {err && <div className="callout bad" role="alert">{err}</div>}

      <div style={{ display: 'flex', gap: 8, justifyContent: m ? 'stretch' : 'flex-end' }}>
        {onCancel && <button type="button" className={m ? 'm-btn ghost' : 'btn'} onClick={onCancel} style={m ? { flex: 1 } : undefined}>Cancel</button>}
        <button type="submit" className={m ? 'm-btn' : 'btn primary'} disabled={busy} style={m ? { flex: 2 } : undefined}>
          {busy ? 'Saving…' : 'Save receipt'}
        </button>
      </div>
    </form>
  );
}
