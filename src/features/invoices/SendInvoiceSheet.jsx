import { useRef } from 'react';
import { Download, Share2 } from 'lucide-react';
import { Sheet } from '../../components/VisitTools';
import { useBackClose } from '../../utils/useBackClose';
import { savedLines } from '../../utils/invoiceCheck';
import { checkText } from '../../utils/useInvoiceChecks';
import InvoiceCard from './InvoiceCard';
import { useInvoicePicture } from './invoicePicture';
import { SAMPLE_GCASH } from './payCodes';

// A saved invoice as the client sees it, ready to send again. It writes nothing.
export default function SendInvoiceSheet({ invoice, check, onCheck, onClose }) {
  const card = useRef(null);
  const { exporting, share, download } = useInvoicePicture(card, invoice.toName);
  useBackClose(true, onClose);
  const ownGcash = SAMPLE_GCASH;
  return (
    <Sheet title="Send invoice" close={onClose}>
      {check && (
        <div className="check-note">
          <span>{checkText(check.kind)}</span>
          <button type="button" className="btn btn-ghost" onClick={onCheck}>Check first</button>
        </div>
      )}
      <div className="send-card" role="region" aria-label="Invoice preview" tabIndex={0}>
        <InvoiceCard ref={card} gcash={invoice.gcash || ownGcash} ownGcash={ownGcash}
          toName={invoice.toName} pets={invoice.pets} total={Number(invoice.total) || 0}
          lineItems={savedLines(invoice)}
          paid={Number(invoice.paid) || 0} tip={Number(invoice.tip) || 0} />
      </div>
      <div className="pc-buttons">
        <button type="button" className="btn btn-ghost" disabled={exporting} onClick={download}><Download size={16} /> Save picture</button>
        <button type="button" className="btn btn-lime" disabled={exporting} onClick={share}><Share2 size={16} /> {exporting ? 'Working…' : 'Share'}</button>
      </div>
    </Sheet>
  );
}
