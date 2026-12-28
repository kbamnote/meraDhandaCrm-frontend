/**
 * Where the sticker on a machine leads. Our own staff, signed in, go straight
 * to the entry form under their own name.
 *
 * For anybody else, NO LOGIN. The person holding the phone is a service engineer who has
 * never had an account here, so the page has to be obvious: which machine,
 * prove your number, say what you did.
 *
 * Three steps, one at a time. A single long form asking for a mobile
 * number, a code and a service report all at once reads as a trap to
 * somebody who was expecting to sign a paper docket.
 */
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { machineAdminApi, machineQrApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useT } from '../i18n/LanguageContext';
import MachineEntryForm from '../components/machines/MachineEntryForm';
import { MACHINE_TEXT, fill } from '../components/machines/text';

const card = {
  background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12,
  padding: 18, marginBottom: 14, boxShadow: '0 1px 2px rgba(0,0,0,.04)',
};
const label = { fontSize: 12, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 4 };
const input = {
  width: '100%', padding: '10px 12px', fontSize: 15, borderRadius: 8,
  border: '1px solid #d1d5db', boxSizing: 'border-box',
};
const btn = (primary) => ({
  padding: '11px 18px', fontSize: 15, fontWeight: 600, borderRadius: 8, cursor: 'pointer',
  border: primary ? 'none' : '1px solid #d1d5db',
  background: primary ? '#A64429' : '#fff',
  color: primary ? '#fff' : '#374151',
});

/** Signed-in staff who scanned: which machine, what happened, saved. */
/**
 * The last few jobs on this machine.
 *
 * Deliberately plain: the person reading it is holding a phone at a noisy
 * machine, often with one hand, and wants to know what was tried recently
 * before they start. Date, what was done, what was replaced, who did it.
 *
 * No costs. The shop's price from the last engineer is not the next
 * engineer's business, and he may well be quoting against it.
 */
function PastJobs({ records }) {
  const t = useT(MACHINE_TEXT);
  if (!records) return null;
  return (
    <div style={card} data-testid="past-jobs">
      <h3 style={{ fontSize: 15, marginTop: 0 }}>{t('pastJobs')}</h3>
      {records.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--text3)', margin: 0 }} data-testid="no-past-jobs">
          {t('noPastJobs')}
        </p>
      ) : records.map((r) => (
        <div key={r.id} data-testid="past-job"
          style={{ borderTop: '1px solid #e5e7eb', padding: '10px 0', fontSize: 13 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <strong>{r.serviceDate}</strong>
            <span style={{ color: 'var(--text3)' }}>
              {r.byName || t('someone')}{r.byStaff ? '' : ` · ${t('engineer')}`}
            </span>
          </div>
          {r.complaint && <div style={{ color: 'var(--text3)', marginTop: 2 }}>{r.complaint}</div>}
          {r.workDone && <div style={{ marginTop: 2 }}>{r.workDone}</div>}
          {r.partsReplaced && r.partsReplaced.length > 0 && (
            <div style={{ color: 'var(--text3)', marginTop: 2 }} data-testid="past-parts">
              {t('parts')}: {r.partsReplaced.map((p) => `${p.name}${p.qty > 1 ? ` ×${p.qty}` : ''}`).join(', ')}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function StaffUpdate({ machine: first, records: firstRecords, token, name }) {
  const t = useT(MACHINE_TEXT);
  const [machine, setMachine] = useState(first);
  const [records, setRecords] = useState(firstRecords || []);
  const [saved, setSaved] = useState(false);
  const again = () => machineAdminApi.scan(token)
    .then((r) => { setMachine(r.machine); setRecords(r.records || []); })
    .catch(() => {}).finally(() => setSaved(false));
  return (
    <div className="crm-stack" style={{ maxWidth: 560, margin: '0 auto', padding: 16 }} data-testid="staff-update">
      <div className="card">
        <h1 className="crm-page-title" data-testid="machine-name">{machine.name}</h1>
        <div style={{ color: 'var(--text2)', marginTop: 4 }}>{[machine.number, machine.location || machine.dept].filter(Boolean).join(' · ')}</div>
        <div style={{ marginTop: 8 }}>{t('last')}: <b>{machine.lastDate || '—'}</b></div>
        <div>{t('next')}: <b style={machine.overdue ? { color: 'var(--red)' } : undefined}>{machine.nextDate || '—'}</b></div>
        <div style={{ color: 'var(--text2)', fontSize: 13, marginTop: 8 }}>{fill(t('as'), { name })}</div>
      </div>
      {saved ? (
        <div className="card" style={{ textAlign: 'center' }} data-testid="staff-saved">
          <p style={{ marginBottom: 12, fontWeight: 600 }}>{t('thanks')}</p>
          <button className="btn btn-outline" onClick={again}>{t('another')}</button>
        </div>
      ) : <div className="card"><MachineEntryForm machine={machine} viaQr onSaved={() => setSaved(true)} /></div>}
      <PastJobs records={records} />
    </div>
  );
}

export default function MachineServicePage() {
  const { token } = useParams();
  const { user, profile, loading } = useAuth();
  const { data: mine, records, done } = useStaffScan(token, user, loading);
  if (loading || !done) return <div style={{ padding: 40, textAlign: 'center' }}>Loading…</div>;
  return mine
    ? <StaffUpdate machine={mine} records={records} token={token} name={profile?.name || user.email} />
    : <EngineerService token={token} signedIn={!!user} />;
}

/** The machine, when the person signed in works where it stands. */
function useStaffScan(token, user, loading) {
  const [state, setState] = useState({ data: null, done: false });
  const uid = user?.uid;
  useEffect(() => {
    if (loading) return undefined;
    if (!uid) { setState({ data: null, done: true }); return undefined; }
    let live = true;
    machineAdminApi.scan(token)
      .then((r) => { if (live) setState({ data: r.machine, records: r.records || [], done: true }); })
      .catch(() => { if (live) setState({ data: null, done: true }); });
    return () => { live = false; };
  }, [token, uid, loading]);
  return state;
}

function EngineerService({ token, signedIn }) {
  const t = useT(MACHINE_TEXT);
  const [machine, setMachine] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [step, setStep] = useState('mobile');   // mobile → code → who → form → done
  const [mobile, setMobile] = useState('');
  const [code, setCode] = useState('');
  const [session, setSession] = useState(null);
  const [engineer, setEngineer] = useState('');
  // Who the number turned out to be, and what they say they are.
  const [person, setPerson] = useState(null);
  const [past, setPast] = useState(null);
  const [role, setRole] = useState('engineer');
  const [nameInput, setNameInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState({
    serviceDate: today, complaint: '', workDone: '', remarks: '', nextServiceDate: '',
  });
  const [parts, setParts] = useState([]);
  const [photos, setPhotos] = useState([]);

  useEffect(() => {
    machineQrApi.machine(token)
      .then((d) => setMachine(d.machine))
      .catch((e) => setLoadError(e.response?.data?.error || 'This QR code is not valid'));
  }, [token]);

  const askForCode = async () => {
    setErr(''); setBusy(true);
    try {
      const r = await machineQrApi.requestOtp(token, mobile);
      // Any number can ask for a code now: this is the shop's own machine
      // log, and a technician nobody entered yet still did the work.
      setMsg(r.message || 'A code is on its way to that number.');
      setStep('code');
    } catch (e) {
      setErr(e.response?.data?.error || 'Could not request a code');
    } finally { setBusy(false); }
  };

  const verify = async () => {
    setErr(''); setBusy(true);
    try {
      const r = await machineQrApi.verifyOtp(token, mobile, code);
      setSession(r.sessionToken);
      const p = r.person || { kind: 'unknown', name: r.engineerName || null };
      setPerson(p);
      // Pre-chosen where the shop already knows the number, so its own
      // people tap straight through instead of filling in what it holds.
      setRole(p.kind === 'staff' ? 'staff' : 'engineer');
      setNameInput(p.name || '');
      setEngineer(p.name || '');
      setMsg('');
      setStep('who');
      // Loaded now, not on the bare scan: the code is what earns it.
      machineQrApi.history(token, r.sessionToken)
        .then((h) => setPast(h.records || []))
        .catch(() => setPast([]));
    } catch (e) {
      setErr(e.response?.data?.error || 'That code was not accepted');
    } finally { setBusy(false); }
  };

  const addPhoto = async (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    setBusy(true);
    try {
      const r = await machineQrApi.uploadPhoto(token, f, session);
      setPhotos((p) => p.concat([{ url: r.url, name: f.name }]).slice(0, 6));
    } catch {
      setErr('Could not attach that photo');
    } finally { setBusy(false); e.target.value = ''; }
  };

  const submit = async () => {
    setErr('');
    if (!form.workDone.trim()) { setErr('Please say what work was done'); return; }
    setBusy(true);
    try {
      await machineQrApi.fileService(token, {
        ...form,
        sessionToken: session,
        role,
        filedByName: nameInput.trim(),
        partsReplaced: parts.filter((p) => p.name.trim()),
        photos,
      });
      setStep('done');
    } catch (e) {
      setErr(e.response?.data?.error || 'Could not file the report');
    } finally { setBusy(false); }
  };

  if (loadError) {
    return (
      <div style={{ maxWidth: 520, margin: '40px auto', padding: 16 }}>
        <div style={{ ...card, textAlign: 'center' }} data-testid="qr-invalid">
          <div style={{ fontSize: 40 }}>🚫</div>
          <h2 style={{ fontSize: 18 }}>{loadError}</h2>
          <p style={{ fontSize: 13, color: 'var(--text3)' }}>
            Ask the office for a current code. A sticker stops working once it has been replaced.
          </p>
        </div>
      </div>
    );
  }

  if (!machine) return <div style={{ padding: 40, textAlign: 'center', color: 'var(--text3)' }}>Loading…</div>;

  return (
    <div style={{ maxWidth: 520, margin: '0 auto', padding: 16, background: '#f8fafc', minHeight: '100vh' }}>
      <div style={{ ...card, background: '#A64429', color: '#fff', border: 'none' }}>
        <div style={{ fontSize: 11, opacity: 0.85, letterSpacing: 0.5 }}>MACHINE SERVICE REPORT</div>
        <h1 style={{ fontSize: 20, margin: '4px 0 2px' }} data-testid="machine-name">{machine.name}</h1>
        <div style={{ fontSize: 13, opacity: 0.9 }}>
          {machine.number ? `${machine.number} · ` : ''}{machine.dept || ''}
        </div>
        {machine.lastServiceDate && (
          <div style={{ fontSize: 12, opacity: 0.85, marginTop: 8 }}>
            Last serviced {machine.lastServiceDate}
            {machine.nextDueDate ? ` · next due ${machine.nextDueDate}` : ''}
          </div>
        )}
      </div>

      {err && (
        <div data-testid="error" style={{ ...card, background: 'var(--red-light)', borderColor: 'var(--border)', color: 'var(--red)', fontSize: 14 }}>
          {err}
        </div>
      )}

      {step === 'mobile' && (
        <div style={card}>
          <h3 style={{ fontSize: 15, marginTop: 0 }}>Confirm who you are</h3>
          <p style={{ fontSize: 13, color: 'var(--text3)', marginTop: 0 }}>
            Enter the mobile number the shop has registered for you. We will send a six-digit code to it.
          </p>
          <label style={label}>Mobile number</label>
          <input style={input} type="tel" inputMode="numeric" data-testid="mobile-input"
            placeholder="10-digit mobile" value={mobile}
            onChange={(e) => setMobile(e.target.value)} />
          <div style={{ marginTop: 14 }}>
            <button style={btn(true)} data-testid="request-otp"
              onClick={askForCode} disabled={busy || mobile.replace(/\D/g, '').length < 10}>
              {busy ? 'Sending…' : 'Send me a code'}
            </button>
          </div>
          {signedIn ? null : (
            <Link to={`/login?next=/service/${token}`} data-testid="staff-sign-in" style={{ display: 'inline-block', marginTop: 16, color: '#A64429', fontWeight: 600 }}>
              {t('staffSignIn')}
            </Link>
          )}
        </div>
      )}

      {step === 'code' && (
        <div style={card}>
          <h3 style={{ fontSize: 15, marginTop: 0 }}>Enter the code</h3>
          {msg && <p data-testid="otp-message" style={{ fontSize: 13, color: 'var(--text3)', marginTop: 0 }}>{msg}</p>}
          <label style={label}>Six-digit code</label>
          <input style={{ ...input, letterSpacing: 6, fontSize: 20, textAlign: 'center' }}
            type="tel" inputMode="numeric" maxLength={6} data-testid="code-input"
            value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          <div className="flex" style={{ marginTop: 14, gap: 8 }}>
            <button style={btn(true)} data-testid="verify-otp"
              onClick={verify} disabled={busy || code.length !== 6}>
              {busy ? 'Checking…' : 'Verify'}
            </button>
            <button style={btn(false)} data-testid="back-to-mobile"
              onClick={() => { setStep('mobile'); setCode(''); setErr(''); }} disabled={busy}>
              Change number
            </button>
          </div>
        </div>
      )}

      {step === 'who' && (
        <div style={card}>
          <h3 style={{ fontSize: 15, marginTop: 0 }}>Who are you?</h3>
          {person && person.kind !== 'unknown' ? (
            <p data-testid="recognised" style={{ fontSize: 13, color: 'var(--green)', marginTop: 0 }}>
              ✓ This number is on file as <strong>{person.name}</strong>
            </p>
          ) : (
            <p data-testid="not-recognised" style={{ fontSize: 13, color: 'var(--text3)', marginTop: 0 }}>
              This number is not on file, so please tell us who you are. It goes on the machine's record.
            </p>
          )}

          {/*
            * Two big buttons rather than a dropdown: this is filled in
            * standing at a machine, often one-handed.
            */}
          <div className="flex" style={{ gap: 8, margin: '10px 0 14px' }}>
            {[['staff', 'I work here'], ['engineer', 'Outside engineer']].map(([v, labelText]) => (
              <button key={v} type="button" data-testid={`role-${v}`}
                onClick={() => setRole(v)}
                style={{ ...btn(role === v), flex: 1 }}>
                {labelText}
              </button>
            ))}
          </div>

          <label style={label}>Your name</label>
          <input style={input} data-testid="who-name" maxLength={80}
            value={nameInput} onChange={(e) => setNameInput(e.target.value)} />

          <div className="flex" style={{ marginTop: 14, gap: 8 }}>
            <button style={btn(true)} data-testid="who-continue"
              onClick={() => { setEngineer(nameInput.trim()); setStep('form'); }}
              disabled={busy || !nameInput.trim()}>
              Continue
            </button>
          </div>
        </div>
      )}

      {step === 'form' && (
        <>
          <div style={{ ...card, background: 'var(--green-light)', borderColor: 'var(--border)' }}>
            <div style={{ fontSize: 13, color: 'var(--green)' }} data-testid="verified-as">
              ✓ <strong>{engineer}</strong> — {role === 'staff' ? 'works here' : 'outside engineer'}
            </div>
          </div>

          <div style={card}>
            <div style={{ marginBottom: 12 }}>
              <label style={label}>Service date</label>
              <input style={input} type="date" data-testid="service-date" value={form.serviceDate}
                onChange={(e) => setForm({ ...form, serviceDate: e.target.value })} />
            </div>
            <div style={{ marginBottom: 12 }}>
              <label style={label}>Complaint / reported fault</label>
              <textarea style={{ ...input, minHeight: 60 }} data-testid="complaint" value={form.complaint}
                placeholder="What was the machine doing?"
                onChange={(e) => setForm({ ...form, complaint: e.target.value })} />
            </div>
            <div style={{ marginBottom: 12 }}>
              <label style={label}>Work performed *</label>
              <textarea style={{ ...input, minHeight: 80 }} data-testid="work-done" value={form.workDone}
                placeholder="What did you actually do?"
                onChange={(e) => setForm({ ...form, workDone: e.target.value })} />
            </div>

            <div style={{ marginBottom: 12 }}>
              <label style={label}>Parts replaced</label>
              {parts.map((p, i) => (
                <div key={i} className="flex" style={{ gap: 6, marginBottom: 6 }}>
                  <input style={{ ...input, flex: 1 }} data-testid="part-name" placeholder="Part name"
                    value={p.name}
                    onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                  <input style={{ ...input, width: 70 }} type="number" min="1" data-testid="part-qty"
                    value={p.qty}
                    onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, qty: Number(e.target.value) || 1 } : x)))} />
                  <button style={btn(false)} onClick={() => setParts(parts.filter((_, j) => j !== i))}>×</button>
                </div>
              ))}
              {parts.length < 20 && (
                <button style={{ ...btn(false), fontSize: 13, padding: '7px 12px' }} data-testid="add-part"
                  onClick={() => setParts(parts.concat([{ name: '', qty: 1 }]))}>+ Add a part</button>
              )}
            </div>

            <div style={{ marginBottom: 12 }}>
              <label style={label}>Photographs ({photos.length}/6)</label>
              <div className="flex" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                {photos.map((p) => (
                  <img key={p.url} src={p.url} alt="" data-testid="service-photo"
                    style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 6, border: '1px solid #e5e7eb' }} />
                ))}
              </div>
              {photos.length < 6 && (
                <label style={{ ...btn(false), fontSize: 13, padding: '7px 12px', display: 'inline-block' }}>
                  📷 Add a photo
                  <input type="file" accept="image/*" data-testid="photo-input"
                    style={{ display: 'none' }} onChange={addPhoto} disabled={busy} />
                </label>
              )}
            </div>

            <div style={{ marginBottom: 12 }}>
              <label style={label}>Remarks</label>
              <textarea style={{ ...input, minHeight: 60 }} data-testid="remarks" value={form.remarks}
                placeholder="Anything the shop should know"
                onChange={(e) => setForm({ ...form, remarks: e.target.value })} />
            </div>
            <div style={{ marginBottom: 4 }}>
              <label style={label}>Recommended next service</label>
              <input style={input} type="date" data-testid="next-service" value={form.nextServiceDate}
                onChange={(e) => setForm({ ...form, nextServiceDate: e.target.value })} />
              <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 4 }}>
                This updates the machine&apos;s next-service date.
              </div>
            </div>
          </div>

          <button style={{ ...btn(true), width: '100%' }} data-testid="submit-service"
            onClick={submit} disabled={busy}>
            {busy ? 'Filing…' : 'File the service report'}
          </button>
          <div style={{ fontSize: 11, color: 'var(--text3)', textAlign: 'center', margin: '10px 0 30px' }}>
            Filed against your verified number. It cannot be edited afterwards.
          </div>
        </>
      )}

      {step === 'form' && <PastJobs records={past} />}

      {step === 'done' && (
        <div style={{ ...card, textAlign: 'center' }} data-testid="service-done">
          <div style={{ fontSize: 44 }}>✅</div>
          <h2 style={{ fontSize: 18, margin: '6px 0' }}>Report filed</h2>
          <p style={{ fontSize: 13, color: 'var(--text3)' }}>
            Thank you. {machine.name} has been updated and the office can see your report.
          </p>
        </div>
      )}
    </div>
  );
}
