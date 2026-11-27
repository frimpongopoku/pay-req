'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

type Result = { ok: true } | { ok: false; error: string };

export function Composer({ action, placeholder, note }: { action: (body: string) => Promise<Result>; placeholder: string; note?: string }) {
  const router = useRouter();
  const [body, setBody] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, start] = useTransition();

  function send() {
    const text = body.trim();
    if (!text) return;
    setErr(null);
    start(async () => {
      const r = await action(text);
      if (!r.ok) { setErr(r.error); return; }
      setBody('');
      router.refresh();
    });
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <form className="composer" onSubmit={e => { e.preventDefault(); send(); }}>
        <label htmlFor="reply" className="sr-only">Write a comment</label>
        <textarea
          id="reply"
          rows={2}
          value={body}
          placeholder={placeholder}
          onChange={e => setBody(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); } }}
        />
        <button type="submit" className="btn sm primary" disabled={busy || !body.trim()}>{busy ? 'Sending…' : 'Send'}</button>
      </form>
      {(err || note) && <span className="small" style={{ color: err ? 'var(--st-den)' : 'var(--ink-3)' }}>{err ?? note}</span>}
    </div>
  );
}
