'use client';
import { useEffect, useRef, useState } from 'react';
import { MI } from '@/components/ui/icons';
import { ReceiptForm } from '@/components/requests/ReceiptForm';
import { addMyReceipt } from '../actions';

/** Receipt capture on the phone: a sticky button that opens the camera form in place. */
export function ReceiptUpload({ requestId, currency, outstanding, startOpen }: { requestId: string; currency: string; outstanding: number; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => { if (open) box.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, [open]);

  return (
    <>
      {open && (
        <div ref={box} className="m-card" style={{ scrollMarginBottom: 120 }}>
          <h2>Add a receipt</h2>
          <ReceiptForm variant="mobile" currency={currency} outstanding={outstanding} action={addMyReceipt.bind(null, requestId)} onCancel={() => setOpen(false)} />
        </div>
      )}
      {!open && (
        <div className="m-cta" style={{ bottom: 'calc(64px + env(safe-area-inset-bottom))', paddingBottom: 12, borderTop: 0, background: 'transparent', backdropFilter: 'none' }}>
          <div className="m-cta-inner">
            <button type="button" className="m-btn" onClick={() => setOpen(true)}>{MI.cam}{outstanding > 0 ? 'Snap receipt' : 'Add another receipt'}</button>
          </div>
        </div>
      )}
    </>
  );
}
