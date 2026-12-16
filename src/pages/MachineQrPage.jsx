import Icon from '../components/common/Icon';
/**
 * Machines, their service stickers, and what engineers have filed (#8–#11).
 *
 * Two jobs on one page because they are the same job from the shop's side:
 * issue the sticker that lets an engineer file, then read what they filed.
 *
 * The QR is drawn IN THE BROWSER. The elsewhere-in-this-app habit of asking
 * api.qrserver.com for a QR image would hand the token — which is the key to
 * a public write endpoint — to a third party.
 */
import { useEffect, useState, useCallback } from 'react';
import QRCode from 'qrcode';
import { machineAdminApi, dbApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { showToast } from '../components/common/toast';

const MANAGER_ROLES = ['owner', 'admin', 'superadmin', 'manager', 'floor_manager'];

const card = {
  background: 'var(--card, #fff)', border: '1px solid var(--border, #e5e7eb)',
  borderRadius: 12, padding: 16, marginBottom: 14,
};

export default function MachineQrPage() {
  const { profile } = useAuth();
  const [machines, setMachines] = useState([]);
  const isManager = MANAGER_ROLES.includes(profile?.role);

  const [selected, setSelected] = useState(null);
  const [history, setHistory] = useState(null);
  const [qrSvg, setQrSvg] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [outbox, setOutbox] = useState(null);

  const serviceUrl = token ? `${window.location.origin}/service/${token}` : '';

  const load = useCallback(async (id) => {
    /*
     * Deliberately does NOT clear the token. issue() calls this straight
     * after issuing, and the token is displayed only once — clearing it
     * here made the freshly-issued QR vanish before it could be printed.
     * Switching machines is what clears it, below.
     */
    setBusy(true); setHistory(null);
    try {
      setHistory(await machineAdminApi.history(id));
    } catch (e) {
      showToast(e.response?.data?.error || 'Could not load the history', 'error');
    } finally { setBusy(false); }
  }, []);

  useEffect(() => { dbApi.list('machines').then((r) => setMachines(Array.isArray(r) ? r : (r.items || []))).catch(() => setMachines([])); }, []);

  // A different machine means the previous machine's code is not ours to show.
  useEffect(() => { setToken(''); setQrSvg(''); }, [selected]);
  useEffect(() => { if (selected) load(selected); }, [selected, load]);

  // Redrawn whenever a new token is issued.
  useEffect(() => {
    if (!serviceUrl) { setQrSvg(''); return; }
    QRCode.toString(serviceUrl, { type: 'svg', margin: 1, width: 220 })
      .then(setQrSvg)
      .catch(() => setQrSvg(''));
  }, [serviceUrl]);

  const issue = async () => {
    const already = history?.machine?.hasQr;
    if (already && !window.confirm(
      'This machine already has a QR code.\n\n'
      + 'Issuing a new one KILLS the sticker currently on the machine — '
      + 'an engineer scanning the old one will be turned away until you print and fit the new sticker.\n\n'
      + 'Issue a new code?',
    )) return;
    setBusy(true);
    try {
      const r = await machineAdminApi.issueQr(selected);
      setToken(r.token);
      showToast(r.replaced ? 'New code issued — print and fit the new sticker' : 'QR code issued', 'success');
      await load(selected);
    } catch (e) {
      showToast(e.response?.data?.error || 'Could not issue a code', 'error');
    } finally { setBusy(false); }
  };

  const revoke = async () => {
    if (!window.confirm('Revoke this machine\'s QR code? The sticker on the machine stops working immediately.')) return;
    setBusy(true);
    try {
      await machineAdminApi.revokeQr(selected);
      setToken('');
      showToast('QR code revoked', 'success');
      await load(selected);
    } catch (e) {
      showToast(e.response?.data?.error || 'Could not revoke', 'error');
    } finally { setBusy(false); }
  };

  const loadOutbox = async () => {
    try { setOutbox(await machineAdminApi.otpOutbox()); } catch (e) {
      showToast(e.response?.data?.error || 'Could not load codes', 'error');
    }
  };

  const printSticker = () => {
    const w = window.open('', '_blank');
    if (!w) return;
    const m = history?.machine || {};
    w.document.write(`<html><head><title>Service QR — ${m.name || ''}</title></head>
      <body style="font-family:system-ui;text-align:center;padding:30px">
        <h2 style="margin:0 0 4px">${m.name || 'Machine'}</h2>
        <div style="font-size:13px;color:#555;margin-bottom:14px">${m.number || ''}</div>
        ${qrSvg}
        <p style="font-size:13px;max-width:300px;margin:14px auto 0">
          Service engineers: scan to file your service report.
        </p>
      </body></html>`);
    w.document.close();
    w.print();
  };

  if (!isManager) {
    return <div style={{ padding: 24 }} data-testid="not-allowed">Only management can manage machine QR codes.</div>;
  }

  return (
    <div style={{ padding: 16, maxWidth: 1000, margin: '0 auto' }}>
      <h1 style={{ fontSize: 22, marginBottom: 4 }}><Icon name="Wrench" className="crm-icon-inline" /> Machine Service QR</h1>
      <p style={{ fontSize: 13, color: '#6b7280', marginTop: 0 }}>
        Put a sticker on a machine and a service engineer can file their report by scanning it —
        no login, verified by the mobile number you already hold for them.
      </p>

      <div style={card}>
        <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 6 }}>Machine</label>
        <select
          data-testid="machine-select"
          value={selected || ''}
          onChange={(e) => setSelected(e.target.value || null)}
          style={{ width: '100%', maxWidth: 400, padding: '9px 12px', borderRadius: 8, border: '1px solid #d1d5db' }}
        >
          <option value="">Choose a machine…</option>
          {machines.map((m) => (
            <option key={m.id || m._id} value={m.id || m._id}>
              {m.name}{m.number ? ` (${m.number})` : ''}
            </option>
          ))}
        </select>
      </div>

      {busy && <div style={{ fontSize: 13, color: '#6b7280' }}>Loading…</div>}

      {history && (
        <>
          <div style={card}>
            <div className="flex" style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <strong style={{ fontSize: 15 }}>{history.machine.name}</strong>
                <div style={{ fontSize: 12, color: '#6b7280' }}>
                  {history.machine.hasQr
                    ? '✓ A sticker is active on this machine'
                    : 'No active sticker — engineers cannot file for this machine'}
                </div>
              </div>
              <div className="flex" style={{ gap: 8 }}>
                <button className="btn" data-testid="issue-qr" onClick={issue} disabled={busy}>
                  {history.machine.hasQr ? 'Issue a new code' : 'Issue QR code'}
                </button>
                {history.machine.hasQr && (
                  <button className="btn" data-testid="revoke-qr" onClick={revoke} disabled={busy}>Revoke</button>
                )}
              </div>
            </div>

            {/*
              * The token is shown ONCE, right after it is issued. It is not
              * stored in this page and the history endpoint never returns it:
              * a manager who needs it again issues a new one.
              */}
            {qrSvg && (
              <div style={{ marginTop: 14, textAlign: 'center', borderTop: '1px solid #e5e7eb', paddingTop: 14 }}>
                <div data-testid="qr-image" dangerouslySetInnerHTML={{ __html: qrSvg }} />
                <div style={{ fontSize: 11, color: '#6b7280', wordBreak: 'break-all', margin: '8px 0' }}>{serviceUrl}</div>
                <button className="btn" data-testid="print-sticker" onClick={printSticker}><Icon name="Printer" /> Print the sticker</button>
                <div style={{ fontSize: 11, color: '#92400e', marginTop: 8 }}>
                  Print this now — the code is shown only once.
                </div>
              </div>
            )}
          </div>

          <div style={card}>
            <div className="flex" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 15 }}>Service history ({history.records.length})</strong>
              <button className="btn" data-testid="load-outbox" onClick={loadOutbox} style={{ fontSize: 12 }}>
                Waiting codes
              </button>
            </div>

            {outbox && (
              <div style={{ marginTop: 10, padding: 10, background: '#fffbeb', borderRadius: 8, fontSize: 13 }}>
                {outbox.delivery?.note && (
                  <div style={{ color: '#92400e', marginBottom: 6 }} data-testid="delivery-note">{outbox.delivery.note}</div>
                )}
                {outbox.codes.length === 0
                  ? <div style={{ color: '#6b7280' }}>No codes waiting.</div>
                  : outbox.codes.map((c) => (
                    <div key={c.id} data-testid="outbox-row" style={{ padding: '4px 0' }}>
                      <strong>{c.code}</strong> — {c.vendorName || c.mobile} ({c.machineName})
                    </div>
                  ))}
              </div>
            )}

            {history.records.length === 0 ? (
              <p style={{ fontSize: 13, color: '#6b7280' }}>Nothing filed for this machine yet.</p>
            ) : history.records.map((r) => (
              <div key={r.id} data-testid="service-record"
                style={{ borderTop: '1px solid #e5e7eb', padding: '12px 0' }}>
                <div className="flex" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                  <strong style={{ fontSize: 14 }}>{r.serviceDate}</strong>
                  <span style={{ fontSize: 12, color: '#6b7280' }}>
                    {r.engineer.name}
                    {r.engineer.mobile ? ` · ${r.engineer.mobile}` : ''}
                    {r.verification.viaQr ? ' · ✓ OTP verified' : ''}
                  </span>
                </div>
                {r.complaint && <div style={{ fontSize: 13, marginTop: 4 }}><em>Complaint:</em> {r.complaint}</div>}
                <div style={{ fontSize: 13, marginTop: 4 }}>{r.workDone}</div>
                {r.partsReplaced.length > 0 && (
                  <div style={{ fontSize: 12, color: '#374151', marginTop: 4 }}>
                    Parts: {r.partsReplaced.map((p) => `${p.name} ×${p.qty}`).join(', ')}
                  </div>
                )}
                {r.remarks && <div style={{ fontSize: 12, color: '#6b7280', marginTop: 4 }}>{r.remarks}</div>}
                {r.photos.length > 0 && (
                  <div className="flex" style={{ gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                    {r.photos.map((p) => (
                      <a key={p} href={p} target="_blank" rel="noreferrer">
                        <img src={p} alt="" data-testid="record-photo"
                          style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 6, border: '1px solid #e5e7eb' }} />
                      </a>
                    ))}
                  </div>
                )}
                {r.nextServiceDate && (
                  <div style={{ fontSize: 12, color: '#065f46', marginTop: 4 }}>Next service due {r.nextServiceDate}</div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
