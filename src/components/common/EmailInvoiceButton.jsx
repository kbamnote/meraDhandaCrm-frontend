import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { companyEmailApi, describeError } from '../../services/api';
import Icon from './Icon';
import { withPreviousBalance } from './previousBalance';
import { showToast } from './toast';

export default function EmailInvoiceButton({ invoice }) {
  const profile = useAuth()?.profile;
  const [open, setOpen] = useState(false);
  const canSend = ['owner', 'admin', 'superadmin'].includes(profile?.role)
    || (profile?.permissions?.['companyEmail.read'] === true && profile?.permissions?.['companyEmail.write'] === true);
  if (!canSend || !invoice?.id) return null;

  return (
    <>
      <button type="button" className="btn btn-sm" onClick={() => setOpen(true)}>
        <Icon name="Mail" /> Send by email
      </button>
      {open && <EmailInvoiceDialog key={invoice.id} invoice={invoice} onClose={() => setOpen(false)} />}
    </>
  );
}

function EmailInvoiceDialog({ invoice, onClose }) {
  const dialog = useRef(null);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const id = invoice.id;

  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);

  useEffect(() => {
    let active = true;
    companyEmailApi.document(id).then(({ to, subject }) => {
      if (active) setDraft({ to, subject, text: 'Please find the attached document.' });
    }).catch((err) => {
      if (active) setError(describeError(err, 'Could not prepare the email'));
    });
    return () => { active = false; };
  }, [id]);

  async function submit(event) {
    event.preventDefault();
    if (!draft || sending || !draft.text.trim()) return;
    setSending(true);
    setError('');
    try {
      const { invoicePdfBase64 } = await import('./invoicePdf');
      const pdf = await invoicePdfBase64(await withPreviousBalance(invoice));
      const result = await companyEmailApi.sendDocument(id, { ...draft, pdf });
      showToast(result.sentCopySaved ? 'Document emailed' : 'Document emailed. The provider could not save a copy in Sent.', result.sentCopySaved ? 'success' : 'info');
      onClose();
    } catch (err) {
      setError(describeError(err, 'Could not email the document'));
    } finally {
      setSending(false);
    }
  }

  return (
    <dialog ref={dialog} className="card no-print" aria-labelledby="email-document-heading"
      style={{ width: 'min(94vw, 480px)', color: 'var(--text)', border: '1px solid var(--border)' }}
      onCancel={(event) => { event.preventDefault(); if (!sending) onClose(); }}>
      <h3 id="email-document-heading">Send by email</h3>
      <p>PDF attachment · {invoice.invoiceNo || 'Sales document'}</p>
      {!draft && !error && <p role="status">Preparing email…</p>}
      {error && <p role="alert" style={{ color: 'var(--red)' }}>{error}</p>}
      <form onSubmit={submit} style={{ display: 'grid', gap: 10 }}>
        {draft && (
          <>
            <label>To
              <input type="email" className="input" value={draft.to} maxLength={254} disabled={sending} required
                onChange={(event) => setDraft({ ...draft, to: event.target.value })} />
            </label>
            <label>Subject
              <input className="input" value={draft.subject} maxLength={300} disabled={sending} required
                onChange={(event) => setDraft({ ...draft, subject: event.target.value })} />
            </label>
            <label>Message
              <textarea className="input" rows={4} value={draft.text} maxLength={50000} disabled={sending} required
                onChange={(event) => setDraft({ ...draft, text: event.target.value })} />
            </label>
          </>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={sending}>Cancel</button>
          {draft && <button type="submit" className="btn btn-primary" disabled={sending}>{sending ? 'Sending…' : 'Send email'}</button>}
        </div>
      </form>
    </dialog>
  );
}
