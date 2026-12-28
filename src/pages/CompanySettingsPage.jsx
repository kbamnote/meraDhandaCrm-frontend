import Icon, { IconLabel } from '../components/common/Icon';
/**
 * Company Settings — admin/superadmin/owner editable company profile.
 *
 * Loads the singleton companySettings/main document (catches 404/403 and
 * starts from an empty form), lets privileged roles edit + save via
 * dbApi.set('companySettings', 'main', {...}). Read-only roles see a notice.
 */
import { useEffect, useState } from 'react';
import { accountingApi, dbApi, tenantApi, uploadApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useT } from '../i18n/LanguageContext';
import { showToast } from '../components/common/toast';
import { ROUGH_M, currentFix } from '../utils/photoStamp';

const EMPTY = {
  name: '', tagline: '', phone: '', email: '', address: '', gstNo: '', website: '',
  // Used by invoice creation (GET /accounting/invoice-defaults): shown in the
  // Bank Details box, and the signatory line at the bottom of every invoice.
  bankAccountNumber: '', bankIFSC: '', bankBranch: '', bankHolderName: '',
  // Optional separate bank account printed on Non-GST / Cash Bills (Bill of Supply).
  nonGstBankAccountNumber: '', nonGstBankIFSC: '', nonGstBankBranch: '', nonGstBankHolderName: '', nonGstUpiId: '',
  // `pan` prints in the invoice header; `upiId` renders the payment QR on the
  // invoice; `signatureImage` is the stamp/sign shown above the signatory line.
  pan: '', upiId: '', signatureImage: '',
  // Scans of the firm's PAN card and a cancelled cheque. Customers ask for
  // these when they set you up as a vendor, so they are kept ONCE here and
  // attached to a bill by ticking a box rather than hunted for each time.
  panCardImage: '', cancelledChequeImage: '',
  authorizedSignatory: '',
  // Default Terms & Conditions per document type — prefilled on every new
  // invoice of that type, still editable per invoice via "Edit Terms".
  termsProforma: '', termsInvoice: '', termsCash: '',
  // What happens when an invoice would take an item below zero.
  negativeStockPolicy: 'clamp',
  // 'regular' or 'composition' — a composition dealer may not collect GST.
  gstScheme: 'regular',
  // Round the invoice total to a whole rupee.
  invoiceRounding: 'nearest',
};

const S = {
  title: { en: '🏢 Company Settings', hi: '🏢 कंपनी सेटिंग्स', hinglish: '🏢 Company Settings', gu: '🏢 કંપની સેટિંગ્સ', mr: '🏢 कंपनी सेटिंग्ज', mwr: '🏢 कंपनी सेटिंग्स' },
  subtitle: { en: 'Your business profile used across invoices, quotes and documents.', hi: 'आपका बिज़नेस प्रोफाइल जो इनवॉइस, कोटेशन और डॉक्युमेंट में इस्तेमाल होता है।', hinglish: 'Aapka business profile jo invoices, quotes aur documents mein use hota hai.', gu: 'તમારી બિઝનેસ પ્રોફાઇલ જે ઇન્વોઇસ, ક્વોટ્સ અને દસ્તાવેજોમાં વપરાય છે.', mr: 'तुमची व्यवसाय प्रोफाइल जी इनव्हॉइस, कोट्स आणि कागदपत्रांत वापरली जाते.', mwr: 'थांरो बिज़नेस प्रोफाइल जको इनवॉइस, कोटेशन अर डॉक्युमेंट में काम आवै।' },
  readOnly: { en: '🔒 You have read-only access. Only admins can change company settings.', hi: '🔒 आपके पास सिर्फ़ देखने का एक्सेस है। सिर्फ़ एडमिन कंपनी सेटिंग्स बदल सकते हैं।', hinglish: '🔒 Aapke paas sirf read-only access hai. Sirf admins company settings change kar sakte hain.', gu: '🔒 તમારી પાસે ફક્ત વાંચવાનો એક્સેસ છે. ફક્ત એડમિન કંપની સેટિંગ્સ બદલી શકે છે.', mr: '🔒 तुमच्याकडे फक्त वाचण्याचा अॅक्सेस आहे. फक्त अॅडमिन कंपनी सेटिंग्ज बदलू शकतात.', mwr: '🔒 थांरे कने सिरफ देखण रो एक्सेस है। सिरफ एडमिन कंपनी सेटिंग्स बदल सको।' },
  name: { en: 'Company name', hi: 'कंपनी का नाम', hinglish: 'Company ka naam', gu: 'કંપનીનું નામ', mr: 'कंपनीचे नाव', mwr: 'कंपनी रो नाम' },
  tagline: { en: 'Tagline', hi: 'टैगलाइन', hinglish: 'Tagline', gu: 'ટેગલાઇન', mr: 'टॅगलाइन', mwr: 'टैगलाइन' },
  phone: { en: 'Phone', hi: 'फ़ोन', hinglish: 'Phone', gu: 'ફોન', mr: 'फोन', mwr: 'फोन' },
  email: { en: 'Email', hi: 'ईमेल', hinglish: 'Email', gu: 'ઈમેલ', mr: 'ईमेल', mwr: 'ईमेल' },
  address: { en: 'Address', hi: 'पता', hinglish: 'Address', gu: 'સરનામું', mr: 'पत्ता', mwr: 'पतो' },
  gstNo: { en: 'GST No.', hi: 'GST नंबर', hinglish: 'GST No.', gu: 'GST નંબર', mr: 'GST क्र.', mwr: 'GST नंबर' },
  website: { en: 'Website', hi: 'वेबसाइट', hinglish: 'Website', gu: 'વેબસાઇટ', mr: 'वेबसाइट', mwr: 'वेबसाइट' },
  saving: { en: 'Saving…', hi: 'सेव हो रहा है…', hinglish: 'Save ho raha hai…', gu: 'સેવ થઈ રહ્યું છે…', mr: 'सेव होत आहे…', mwr: 'सेव हो रियो है…' },
  save: { en: 'Save settings', hi: 'सेटिंग्स सेव करें', hinglish: 'Settings save karein', gu: 'સેટિંગ્સ સેવ કરો', mr: 'सेटिंग्ज सेव करा', mwr: 'सेटिंग्स सेव करो' },
  saved: { en: 'Company settings saved', hi: 'कंपनी सेटिंग्स सेव हो गईं', hinglish: 'Company settings save ho gayi', gu: 'કંપની સેટિંગ્સ સેવ થઈ', mr: 'कंपनी सेटिंग्ज सेव झाली', mwr: 'कंपनी सेटिंग्स सेव हो गी' },
  saveFailed: { en: 'Failed to save', hi: 'सेव नहीं हुआ', hinglish: 'Save nahi hua', gu: 'સેવ નિષ્ફળ', mr: 'सेव अयशस्वी', mwr: 'सेव कोनी हुयो' },
  tryAgain: { en: 'Try again', hi: 'फिर कोशिश करें', hinglish: 'Phir koshish karein', gu: 'ફરી પ્રયાસ કરો', mr: 'पुन्हा प्रयत्न करा', mwr: 'फेर कोशिश करो' },
  loadFailed: { en: 'Failed to load settings', hi: 'सेटिंग्स लोड नहीं हुईं', hinglish: 'Settings load nahi hui', gu: 'સેટિંગ્સ લોડ નિષ્ફળ', mr: 'सेटिंग्ज लोड अयशस्वी', mwr: 'सेटिंग्स लोड कोनी हुई' },
};

const THEMES = [
  { key: 'default', name: 'Rust', color: '#A64429' }, { key: 'forest', name: 'Forest', color: '#0B7B3E' },
  { key: 'royal', name: 'Royal', color: '#2563EB' }, { key: 'sunset', name: 'Sunset', color: '#EA580C' },
  { key: 'purple', name: 'Purple', color: '#7C3AED' }, { key: 'crimson', name: 'Crimson', color: '#DC2626' },
  { key: 'ocean', name: 'Ocean', color: '#14B8A6' }, { key: 'midnight', name: 'Midnight', color: '#3B82F6' },
  { key: 'rose', name: 'Rose', color: '#DB2777' }, { key: 'corporate', name: 'Corporate', color: '#4B5563' },
  { key: 'coffee', name: 'Coffee', color: '#78350F' },
];

function BrandingSection({ canEdit, tenant, refreshTenant }) {
  const cur = (tenant && tenant.settings && tenant.settings.branding) || {};
  const [b, setB] = useState({ theme: cur.theme || 'default', primaryColor: cur.primaryColor || '#C05621', fontSize: cur.fontSize || 14, logo: cur.logo || '' });
  const [custom, setCustom] = useState(!!cur.primaryColor);
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setB((s) => ({ ...s, [k]: v }));

  const uploadLogo = async (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    setBusy(true);
    try { const r = await uploadApi.upload(file); set('logo', r.url); showToast('Logo uploaded — Save to apply', 'success'); }
    catch (err) { showToast(err.response?.data?.error || 'Upload failed', 'error'); }
    finally { setBusy(false); }
  };
  const save = async () => {
    setBusy(true);
    try {
      await tenantApi.update({ settings: { branding: { theme: b.theme, primaryColor: custom ? b.primaryColor : null, fontSize: Number(b.fontSize) || 14, logo: b.logo || null } } });
      await refreshTenant();
      showToast('Branding saved', 'success');
    } catch (e) { showToast(e.response?.data?.error || 'Failed', 'error'); }
    finally { setBusy(false); }
  };

  return (
    <div className="card mb-4" style={{ maxWidth: 560 }}>
      <h3 style={{ marginBottom: 12 }}><Icon name="Palette" className="crm-icon-inline" /> Branding</h3>
      <div className="form-group">
        <label>Logo</label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          {b.logo && <img src={b.logo} alt="logo" style={{ height: 36, maxWidth: 130, objectFit: 'contain', background: '#fff', borderRadius: 6, padding: 4, border: '1px solid var(--border)' }} />}
          {canEdit && <><input id="logoUp" type="file" accept="image/*" onChange={uploadLogo} style={{ display: 'none' }} />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => document.getElementById('logoUp').click()} disabled={busy}>Upload logo</button></>}
          {b.logo && canEdit && <button type="button" className="btn btn-ghost btn-xs" onClick={() => set('logo', '')}>Remove</button>}
        </div>
      </div>
      <div className="form-group">
        <label>Theme</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {THEMES.map((th) => (
            <button key={th.key} type="button" disabled={!canEdit} onClick={() => set('theme', th.key)}
              style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', borderRadius: 8, border: b.theme === th.key ? `2px solid ${th.color}` : '1px solid var(--border)', background: 'var(--surface)', cursor: canEdit ? 'pointer' : 'default', fontSize: 13 }}>
              <span style={{ width: 14, height: 14, borderRadius: '50%', background: th.color }} /> {th.name}
            </button>
          ))}
        </div>
      </div>
      <div className="flex gap-2">
        <div className="form-group" style={{ flex: 1 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input type="checkbox" checked={custom} onChange={(e) => setCustom(e.target.checked)} disabled={!canEdit} /> Custom accent
          </label>
          {custom && <input className="input" type="color" value={b.primaryColor} onChange={(e) => set('primaryColor', e.target.value)} disabled={!canEdit} style={{ height: 40, padding: 4 }} />}
        </div>
        <div className="form-group" style={{ flex: 1 }}>
          <label>Font size: {b.fontSize}px</label>
          <input type="range" min="12" max="18" value={b.fontSize} onChange={(e) => set('fontSize', e.target.value)} disabled={!canEdit} style={{ width: '100%' }} />
        </div>
      </div>
      {canEdit && <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? '…' : 'Save branding'}</button>}
    </div>
  );
}

function GeofenceSection({ canEdit, tenant, refreshTenant }) {
  const cur = (tenant && tenant.settings && tenant.settings.attendanceGeofence) || {};
  const [g, setG] = useState({
    enabled: !!cur.enabled,
    lat: cur.lat != null ? String(cur.lat) : '',
    lng: cur.lng != null ? String(cur.lng) : '',
    radius: cur.radius || 50,
    label: cur.label || '',
  });
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const set = (k, v) => setG((s) => ({ ...s, [k]: v }));

  const useCurrent = async () => {
    setLocating(true);
    try {
      const { coords } = await currentFix();
      const metres = Math.round(coords.accuracy);
      set('lat', coords.latitude.toFixed(6)); set('lng', coords.longitude.toFixed(6));
      if (coords.accuracy > ROUGH_M) showToast(`This location is only approximate (±${metres} m). Use a phone at the office for the exact place.`, 'error');
      else showToast('Location captured — Save to apply', 'success');
    } catch (err) {
      showToast(err.message === 'denied' ? 'Allow location for this website, then try again.' : 'Could not get location', 'error');
    } finally { setLocating(false); }
  };

  const save = async () => {
    const lat = Number(g.lat); const lng = Number(g.lng);
    if (g.enabled && (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0))) {
      return showToast('Set the office location first (lat/lng)', 'error');
    }
    setBusy(true);
    try {
      await tenantApi.update({ settings: { attendanceGeofence: {
        enabled: !!g.enabled,
        lat: Number.isFinite(lat) ? lat : null,
        lng: Number.isFinite(lng) ? lng : null,
        radius: Number(g.radius) || 50,
        label: g.label.trim() || null,
      } } });
      await refreshTenant();
      showToast('Attendance geofence saved', 'success');
    } catch (e) { showToast(e.response?.data?.error || 'Failed', 'error'); }
    finally { setBusy(false); }
  };

  return (
    <div className="card mb-4" style={{ maxWidth: 560 }}>
      <h3 style={{ marginBottom: 4 }}><Icon name="MapPin" className="crm-icon-inline" /> Attendance geofence</h3>
      <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 12 }}>
        When enabled, staff can only punch in/out from the mobile app within this radius of the office (a small GPS-accuracy tolerance is added). Stand at your shop and tap “Use my current location”.
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <input type="checkbox" checked={g.enabled} onChange={(e) => set('enabled', e.target.checked)} disabled={!canEdit} />
        Enable geofenced attendance
      </label>
      <div className="form-group">
        <label>Office location</label>
        <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
          <input className="input" style={{ maxWidth: 160 }} placeholder="Latitude" value={g.lat} onChange={(e) => set('lat', e.target.value)} disabled={!canEdit} />
          <input className="input" style={{ maxWidth: 160 }} placeholder="Longitude" value={g.lng} onChange={(e) => set('lng', e.target.value)} disabled={!canEdit} />
          {canEdit && <button type="button" className="btn btn-ghost btn-sm" onClick={useCurrent} disabled={locating}>{locating ? 'Locating…' : '📍 Use my current location'}</button>}
        </div>
      </div>
      <div className="flex gap-2">
        <div className="form-group" style={{ flex: 1 }}>
          <label>Radius (metres)</label>
          <input className="input" type="number" min="20" value={g.radius} onChange={(e) => set('radius', e.target.value)} disabled={!canEdit} />
        </div>
        <div className="form-group" style={{ flex: 1 }}>
          <label>Label (optional)</label>
          <input className="input" placeholder="Main shop" value={g.label} onChange={(e) => set('label', e.target.value)} disabled={!canEdit} />
        </div>
      </div>
      {g.lat && g.lng ? (
        <a href={`https://www.google.com/maps?q=${g.lat},${g.lng}`} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: 'var(--blue)' }}>View on map ↗</a>
      ) : null}
      {canEdit && <div style={{ marginTop: 12 }}><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? '…' : 'Save geofence'}</button></div>}
    </div>
  );
}

export default function CompanySettingsPage() {
  const { hasRole, tenant, refreshTenant } = useAuth();
  const t = useT(S);
  const [form, setForm] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [signBusy, setSignBusy] = useState(false);
  const [bankAccounts, setBankAccounts] = useState([]);

  useEffect(() => {
    accountingApi.bankAccounts()
      .then((r) => setBankAccounts(((r && r.accounts) || []).filter((a) => a.type === 'bank')))
      .catch(() => {});
  }, []);

  const canEdit = hasRole('admin', 'superadmin', 'owner');

  // Upload the signature/stamp, then store the returned URL on the form. Saved
  // with the rest of the settings, so the user still has to press Save.
  const uploadSignature = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSignBusy(true);
    try {
      const r = await uploadApi.upload(file);
      setForm((f) => ({ ...f, signatureImage: r.url }));
      showToast('Signature uploaded — press Save to apply', 'success');
    } catch (err) {
      showToast(err.response?.data?.error || 'Upload failed', 'error');
    } finally { setSignBusy(false); }
  };

  // Same shape as the signature uploader above; `field` says which of the
  // two documents is being replaced.
  const [docBusy, setDocBusy] = useState('');
  const uploadDoc = (field) => async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDocBusy(field);
    try {
      const r = await uploadApi.upload(file);
      setForm((f) => ({ ...f, [field]: r.url }));
      showToast('Uploaded — press Save to apply', 'success');
    } catch (err) {
      showToast(err.response?.data?.error || 'Upload failed', 'error');
    } finally { setDocBusy(''); }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true); setLoadError('');
        const doc = await dbApi.get('companySettings', 'main');
        if (active && doc) setForm({ ...EMPTY, ...doc });
      } catch (err) {
        // 404 (not created yet) or 403 (no access) → start from empty.
        // Anything else must NOT show the form: saving a blank one over details
        // that merely failed to load wiped the whole company profile.
        if (active && err.response?.status !== 404 && err.response?.status !== 403) {
          setLoadError(err.response?.data?.error || t('loadFailed'));
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const setField = (key, val) => setForm((f) => ({ ...f, [key]: val }));

  const save = async (e) => {
    e.preventDefault();
    if (!canEdit) return;
    setBusy(true);
    try {
      await dbApi.set('companySettings', 'main', { ...form });
      showToast(t('saved'), 'success');
    } catch (err) {
      showToast(err.response?.data?.error || t('saveFailed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="center-screen" data-legacy-id="page-company-settings">
        <div className="spinner" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="card" data-legacy-id="page-company-settings" style={{ textAlign: 'center' }}>
        <p role="alert" style={{ color: 'var(--red)' }}>{loadError}</p>
        <button type="button" className="btn btn-primary" onClick={() => setAttempt((n) => n + 1)}>{t('tryAgain')}</button>
      </div>
    );
  }

  return (
    <div data-legacy-id="page-company-settings">
      <div className="mb-4">
        <h2 className="crm-page-title"><IconLabel label={t('title')} /></h2>
        <div style={{ fontSize: 13, color: 'var(--text2)' }}>
          {t('subtitle')}
        </div>
      </div>

      {!canEdit && (
        <div
          className="card mb-4"
          style={{ background: 'var(--amber-light)', borderColor: 'var(--amber)' }}
        >
          <div style={{ fontSize: 13, color: 'var(--text2)' }}>
            <IconLabel label={t('readOnly')} />
          </div>
        </div>
      )}

      <BrandingSection canEdit={canEdit} tenant={tenant} refreshTenant={refreshTenant} />
      <GeofenceSection canEdit={canEdit} tenant={tenant} refreshTenant={refreshTenant} />

      <form className="card" onSubmit={save} style={{ maxWidth: 560 }}>
        <div className="form-group">
          <label>{t('name')}</label>
          <input
            className="input"
            value={form.name}
            onChange={(e) => setField('name', e.target.value)}
            disabled={!canEdit}
          />
        </div>

        <div className="form-group">
          <label>{t('tagline')}</label>
          <input
            className="input"
            value={form.tagline}
            onChange={(e) => setField('tagline', e.target.value)}
            disabled={!canEdit}
          />
        </div>

        <div className="flex gap-2">
          <div className="form-group" style={{ flex: 1 }}>
            <label>{t('phone')}</label>
            <input
              className="input"
              type="tel"
              value={form.phone}
              onChange={(e) => setField('phone', e.target.value)}
              disabled={!canEdit}
            />
          </div>
          <div className="form-group" style={{ flex: 1 }}>
            <label>{t('email')}</label>
            <input
              className="input"
              type="email"
              value={form.email}
              onChange={(e) => setField('email', e.target.value)}
              disabled={!canEdit}
            />
          </div>
        </div>

        <div className="form-group">
          <label>{t('address')}</label>
          <textarea
            className="input"
            rows={3}
            value={form.address}
            onChange={(e) => setField('address', e.target.value)}
            disabled={!canEdit}
          />
        </div>

        <div className="flex gap-2">
          <div className="form-group" style={{ flex: 1 }}>
            <label>{t('gstNo')}</label>
            <input
              className="input"
              value={form.gstNo}
              onChange={(e) => setField('gstNo', e.target.value)}
              disabled={!canEdit}
            />
          </div>
          <div className="form-group" style={{ flex: 1 }}>
            <label>{t('website')}</label>
            <input
              className="input"
              value={form.website}
              onChange={(e) => setField('website', e.target.value)}
              disabled={!canEdit}
            />
          </div>
        </div>

        <div className="flex gap-2">
          <div className="form-group" style={{ flex: 1 }}>
            <label>PAN Number</label>
            <input className="input" placeholder="AARCM9639F" value={form.pan} onChange={(e) => setField('pan', e.target.value.toUpperCase())} disabled={!canEdit} />
          </div>
          <div className="form-group" style={{ flex: 1 }}>
            <label>UPI ID (payment QR on invoice)</label>
            <input className="input" placeholder="yourbusiness@bank" value={form.upiId} onChange={(e) => setField('upiId', e.target.value)} disabled={!canEdit} />
          </div>
        </div>

        <div className="form-group">
          <label>GST scheme</label>
          <select className="input" value={form.gstScheme || 'regular'}
            onChange={(e) => setField('gstScheme', e.target.value)} disabled={!canEdit}>
            <option value="regular">Regular — collect GST on invoices</option>
            <option value="composition">Composition — cannot collect GST</option>
          </select>
          <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 4 }}>
            Under composition every invoice is issued as a <b>Bill of Supply</b> with no
            tax charged, carrying the declaration the law requires. Switching this
            affects NEW invoices only — documents already issued keep the scheme they
            were raised under.
          </div>
        </div>

        <div className="form-group">
          <label>Invoice total rounding</label>
          <select className="input" value={form.invoiceRounding || 'nearest'}
            onChange={(e) => setField('invoiceRounding', e.target.value)} disabled={!canEdit}>
            <option value="nearest">Round to the nearest rupee</option>
            <option value="up">Always round up</option>
            <option value="down">Always round down</option>
            <option value="none">No rounding — exact paise</option>
          </select>
          <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 4 }}>
            The difference prints as a <b>Round Off</b> line on the invoice and posts to
            the Round Off account, so the document still adds up and the books stay
            balanced to the paisa.
          </div>
        </div>

        <div className="form-group">
          <label>When an invoice would take stock below zero</label>
          <select className="input" value={form.negativeStockPolicy || 'clamp'}
            onChange={(e) => setField('negativeStockPolicy', e.target.value)} disabled={!canEdit}>
            <option value="clamp">Stop at zero (current behaviour)</option>
            <option value="allow">Allow negative stock — show the shortfall</option>
            <option value="block">Block the invoice until stock is entered</option>
          </select>
          <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 4 }}>
            <b>Stop at zero</b> silently loses the shortfall: billing 10 of an item you
            have 4 of leaves 0, not −6, so nothing records that you were 6 short.
            <b> Allow</b> keeps that visible until a purchase corrects it.
            <b> Block</b> refuses the invoice — safest for books, but it stops billing
            when someone simply hasn't entered a delivery yet.
          </div>
        </div>

        <div style={{ borderTop: '1px solid var(--border)', margin: '18px 0 14px' }} />
        <h3 style={{ fontSize: 15, marginBottom: 10 }}><Icon name="Landmark" className="crm-icon-inline" /> Bank Details</h3>
        <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 10 }}>
          Shown on every invoice so customers know where to pay.
        </div>
        <div className="flex gap-2">
          <div className="form-group" style={{ flex: 1 }}>
            <label>Account Number</label>
            <input className="input" value={form.bankAccountNumber} onChange={(e) => setField('bankAccountNumber', e.target.value)} disabled={!canEdit} />
          </div>
          <div className="form-group" style={{ flex: 1 }}>
            <label>IFSC Code</label>
            <input className="input" value={form.bankIFSC} onChange={(e) => setField('bankIFSC', e.target.value.toUpperCase())} disabled={!canEdit} />
          </div>
        </div>
        <div className="flex gap-2">
          <div className="form-group" style={{ flex: 1 }}>
            <label>Bank &amp; Branch</label>
            <input className="input" placeholder="IDFC First, Jhade Bhavan C.A. Road, Nagpur" value={form.bankBranch} onChange={(e) => setField('bankBranch', e.target.value)} disabled={!canEdit} />
          </div>
          <div className="form-group" style={{ flex: 1 }}>
            <label>Account Holder</label>
            <input className="input" placeholder={form.name || 'Defaults to company name'} value={form.bankHolderName} onChange={(e) => setField('bankHolderName', e.target.value)} disabled={!canEdit} />
          </div>
        </div>

        <div style={{ borderTop: '1px solid var(--border)', margin: '18px 0 14px' }} />
        <div className="flex items-center justify-between" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
          <h3 style={{ fontSize: 15, margin: 0 }}><Icon name="Banknote" className="crm-icon-inline" /> Non-GST Bill Bank Details (Optional)</h3>
          {canEdit && bankAccounts.length > 0 && (
            <select
              className="input"
              style={{ width: 'auto', fontSize: 12, padding: '4px 8px' }}
              value=""
              onChange={(e) => {
                const acc = bankAccounts.find((a) => String(a.id) === String(e.target.value));
                if (!acc) return;
                setForm((f) => ({
                  ...f,
                  nonGstBankAccountNumber: acc.accountNumber || '',
                  nonGstBankIFSC: (acc.ifsc || '').toUpperCase(),
                  nonGstBankBranch: [acc.bankName, acc.branch].filter(Boolean).join(', ') || acc.name || '',
                  nonGstBankHolderName: acc.accountHolderName || '',
                  nonGstUpiId: acc.upi || '',
                }));
              }}
            >
              <option value="">Copy from Cash &amp; Bank account…</option>
              {bankAccounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}{a.accountNumber ? ` (••${String(a.accountNumber).slice(-4)})` : ''}
                </option>
              ))}
            </select>
          )}
        </div>
        <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 10 }}>
          Shown on Non-GST / Cash Bills (Bill of Supply) instead of the main bank details above. Leave blank to use the main bank account.
        </div>
        <div className="flex gap-2">
          <div className="form-group" style={{ flex: 1 }}>
            <label>Account Number (Non-GST)</label>
            <input className="input" value={form.nonGstBankAccountNumber} onChange={(e) => setField('nonGstBankAccountNumber', e.target.value)} disabled={!canEdit} />
          </div>
          <div className="form-group" style={{ flex: 1 }}>
            <label>IFSC Code (Non-GST)</label>
            <input className="input" value={form.nonGstBankIFSC} onChange={(e) => setField('nonGstBankIFSC', e.target.value.toUpperCase())} disabled={!canEdit} />
          </div>
        </div>
        <div className="flex gap-2">
          <div className="form-group" style={{ flex: 1 }}>
            <label>Bank &amp; Branch (Non-GST)</label>
            <input className="input" placeholder="e.g. Kotak Mahindra Bank, Vardhman Nagar Branch" value={form.nonGstBankBranch} onChange={(e) => setField('nonGstBankBranch', e.target.value)} disabled={!canEdit} />
          </div>
          <div className="form-group" style={{ flex: 1 }}>
            <label>Account Holder (Non-GST)</label>
            <input className="input" placeholder={form.name || 'Defaults to company name'} value={form.nonGstBankHolderName} onChange={(e) => setField('nonGstBankHolderName', e.target.value)} disabled={!canEdit} />
          </div>
        </div>
        <div className="form-group">
          <label>UPI ID (Payment QR on Non-GST Bill)</label>
          <input className="input" placeholder="e.g. 7219673345@ybl" value={form.nonGstUpiId} onChange={(e) => setField('nonGstUpiId', e.target.value)} disabled={!canEdit} />
        </div>

        <div style={{ borderTop: '1px solid var(--border)', margin: '18px 0 14px' }} />
        <h3 style={{ fontSize: 15, marginBottom: 10 }}><Icon name="ReceiptText" className="crm-icon-inline" /> Invoicing</h3>
        <div className="form-group">
          <label>Authorized Signatory</label>
          <input className="input" placeholder={form.name || 'Defaults to company name'} value={form.authorizedSignatory} onChange={(e) => setField('authorizedSignatory', e.target.value)} disabled={!canEdit} />
        </div>
        <div className="form-group">
          <label>Signature / Stamp image</label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            {form.signatureImage && (
              <img src={form.signatureImage} alt="signature" style={{ height: 54, maxWidth: 160, objectFit: 'contain', background: '#fff', border: '1px solid var(--border)', borderRadius: 6, padding: 4 }} />
            )}
            {canEdit && (
              <>
                <input id="signUp" type="file" accept="image/*" style={{ display: 'none' }} onChange={uploadSignature} />
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => document.getElementById('signUp').click()} disabled={signBusy}>
                  {signBusy ? 'Uploading…' : (form.signatureImage ? 'Change image' : 'Upload image')}
                </button>
                {form.signatureImage && <button type="button" className="btn btn-ghost btn-xs" onClick={() => setField('signatureImage', '')}>Remove</button>}
              </>
            )}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 4 }}>
            Printed above the “Authorised Signatory” line on every invoice. A transparent PNG works best.
          </div>
        </div>
        {/* Kept once, sent with a bill when the box is ticked on it. */}
        {[
          { key: 'panCardImage', label: 'PAN card', hint: 'A scan or photo of the firm’s PAN card.' },
          { key: 'cancelledChequeImage', label: 'Cancelled cheque', hint: 'A cancelled cheque showing the account these bills are paid into.' },
        ].map((d) => (
          <div className="form-group" key={d.key}>
            <label>{d.label}</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              {form[d.key] && (
                <img src={form[d.key]} alt={d.label} style={{ height: 54, maxWidth: 160, objectFit: 'contain', background: '#fff', border: '1px solid var(--border)', borderRadius: 6, padding: 4 }} />
              )}
              {canEdit && (
                <>
                  <input id={`up-${d.key}`} type="file" accept="image/*" style={{ display: 'none' }} onChange={uploadDoc(d.key)} />
                  <button type="button" className="btn btn-ghost btn-sm" data-testid={`upload-${d.key}`}
                    onClick={() => document.getElementById(`up-${d.key}`).click()} disabled={docBusy === d.key}>
                    {docBusy === d.key ? 'Uploading…' : (form[d.key] ? 'Change image' : 'Upload image')}
                  </button>
                  {form[d.key] && <button type="button" className="btn btn-ghost btn-xs" onClick={() => setField(d.key, '')}>Remove</button>}
                </>
              )}
            </div>
            <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 4 }}>
              {d.hint} Attach it to a bill by ticking “Attach PAN / cheque” on the invoice form.
            </div>
          </div>
        ))}
        <div className="form-group">
          <label>Default Terms — Proforma Invoice</label>
          <textarea className="input" rows={3} placeholder="1. This is a Proforma Invoice and not a demand for payment.&#10;2. Prices are valid for 7 days from the date of issue." value={form.termsProforma} onChange={(e) => setField('termsProforma', e.target.value)} disabled={!canEdit} />
        </div>
        <div className="form-group">
          <label>Default Terms — GST Tax Invoice</label>
          <textarea className="input" rows={3} placeholder="1. Goods once sold will not be taken back or exchanged.&#10;2. Interest @18% p.a. on bills unpaid after the due date." value={form.termsInvoice} onChange={(e) => setField('termsInvoice', e.target.value)} disabled={!canEdit} />
        </div>
        <div className="form-group">
          <label>Default Terms — Cash / Non-GST Bill</label>
          <textarea className="input" rows={2} placeholder="1. Goods once sold will not be taken back or exchanged." value={form.termsCash} onChange={(e) => setField('termsCash', e.target.value)} disabled={!canEdit} />
        </div>

        {canEdit && (
          <div className="flex gap-2 mt-2">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? t('saving') : t('save')}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
