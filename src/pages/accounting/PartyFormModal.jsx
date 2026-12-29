/**
 * Create New Party / Edit Party — a full page over the app, laid out like the
 * Figma screen: one white card per subject, four fields to a row, and the
 * Cancel / Save buttons always in reach along the bottom.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../../components/common/Icon';
import { showToast } from '../../components/common/toast';
import { accountingApi, uploadApi, describeError } from '../../services/api';
import { useT } from '../../i18n/LanguageContext';
import { fillParty, GSTIN_RE, partyFromGstin } from './gstinDetails';
import './partyForm.css';

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const s = (en, hi, hinglish) => ({ en, hi, hinglish: hinglish || en });

export const PARTY_FORM_TEXT = {
  title:        s('Create New Party', 'नई पार्टी बनाएं'),
  company:      s('Company / Party Details', 'कंपनी / पार्टी विवरण'),
  logo:         s('Party / Company Logo', 'पार्टी / कंपनी लोगो'),
  logoHint:     s('Upload logo • JPG / PNG', 'लोगो अपलोड करें • JPG / PNG'),
  logoType:     s('Please choose a JPG or PNG picture.', 'कृपया JPG या PNG फोटो चुनें।', 'JPG ya PNG photo chunein.'),
  uploading:    s('Uploading…', 'अपलोड हो रहा है…'),
  changeLogo:   s('Change logo', 'लोगो बदलें'),
  nameLabel:    s('Party / Company Name', 'पार्टी / कंपनी का नाम'),
  namePh:       s('Enter company or individual name', 'कंपनी या व्यक्ति का नाम लिखें'),
  categoryPh:   s('Select or type category', 'श्रेणी चुनें या लिखें'),
  phone:        s('Company Contact Number', 'कंपनी संपर्क नंबर'),
  phonePh:      s('Enter contact number', 'संपर्क नंबर लिखें'),
  email:        s('Company Email ID', 'कंपनी ईमेल'),
  emailPh:      s('Enter company email', 'कंपनी ईमेल लिखें'),
  whatsapp:     s('Company WhatsApp Number', 'कंपनी व्हाट्सएप नंबर'),
  whatsappPh:   s('Enter WhatsApp number', 'व्हाट्सएप नंबर लिखें'),
  website:      s('Website (optional)', 'वेबसाइट (वैकल्पिक)'),
  channel:      s('Preferred Communication Channel', 'पसंदीदा संपर्क माध्यम'),
  channelPh:    s('Select preferred channel', 'माध्यम चुनें'),
  vendorCode:   s('Vendor / Supplier Code (optional)', 'विक्रेता / आपूर्तिकर्ता कोड (वैकल्पिक)'),
  vendorCodePh: s('Enter vendor / supplier code', 'कोड लिखें'),
  altPhone:     s('Alternate Contact Number', 'दूसरा संपर्क नंबर'),
  altPhonePh:   s('Enter alternate number', 'दूसरा नंबर लिखें'),
  contactHint:  s('Add contacts from different departments under the same company.', 'एक ही कंपनी के अलग-अलग विभागों के संपर्क जोड़ें।'),
  addContact:   s('+ Add Contact Person', '+ संपर्क व्यक्ति जोड़ें'),
  contactN:     s('Contact Person', 'संपर्क व्यक्ति'),
  primary:      s('Primary contact', 'मुख्य संपर्क'),
  fullName:     s('Enter full name', 'पूरा नाम लिखें'),
  department:   s('Department', 'विभाग'),
  departmentPh: s('Select or add department', 'विभाग चुनें या लिखें'),
  designation:  s('Designation', 'पद'),
  cMobile:      s('Contact Person Mobile', 'संपर्क व्यक्ति मोबाइल'),
  cMobilePh:    s('Enter mobile number', 'मोबाइल नंबर लिखें'),
  cEmail:       s('Contact Person Email ID', 'संपर्क व्यक्ति ईमेल'),
  cEmailPh:     s('Enter personal / work email', 'ईमेल लिखें'),
  cWhatsapp:    s('Contact Person WhatsApp', 'संपर्क व्यक्ति व्हाट्सएप'),
  cDob:         s('Contact Person Date of Birth', 'संपर्क व्यक्ति जन्म तिथि'),
  waPref:       s('WhatsApp preference', 'व्हाट्सएप विकल्प'),
  waSame:       s('Same as contact person mobile', 'मोबाइल नंबर जैसा ही'),
  departments:  s('Departments: Purchase, Marketing, Accounts, HR, Administration, IT, Other / Add new', 'विभाग: Purchase, Marketing, Accounts, HR, Administration, IT, अन्य'),
  dates:        s('Important Dates', 'महत्वपूर्ण तिथियाँ'),
  ownerDob:     s('Party / Owner Date of Birth', 'पार्टी / मालिक की जन्म तिथि'),
  bizAnniv:     s('Business Anniversary', 'व्यवसाय वर्षगांठ'),
  wedAnniv:     s('Wedding Anniversary', 'विवाह वर्षगांठ'),
  reminders:    s('Reminders', 'रिमाइंडर'),
  dateRem:      s('Birthday & anniversary reminders', 'जन्मदिन और वर्षगांठ रिमाइंडर'),
  address:      s('Address Details', 'पता विवरण'),
  streetPh:     s('Enter flat / building, street and locality', 'फ्लैट / बिल्डिंग, सड़क और इलाका लिखें'),
  pincode:      s('Pincode', 'पिनकोड'),
  pincodePh:    s('6-digit pincode', '6 अंकों का पिनकोड'),
  city:         s('City', 'शहर'),
  cityPh:       s('Enter city', 'शहर लिखें'),
  state:        s('State', 'राज्य'),
  statePh:      s('Select state', 'राज्य चुनें'),
  country:      s('Country', 'देश'),
  addShipping:  s('+ Add Shipping Address', '+ शिपिंग पता जोड़ें'),
  tax:          s('Tax & Opening Balance', 'टैक्स और शुरुआती बैलेंस'),
  gstinPh:      s('Enter 15-character GSTIN', '15 अक्षरों का GSTIN लिखें'),
  panPh:        s('Enter PAN number', 'पैन नंबर लिखें'),
  asOn:         s('Opening Balance As On', 'शुरुआती बैलेंस की तारीख'),
  gstTop:       s('GST Number (GSTIN)', 'GST नंबर (GSTIN)'),
  gstHint:      s('Enter the GST number and the name, address and PAN fill in by themselves.', 'GST नंबर लिखें, नाम, पता और PAN अपने आप भर जाएंगे।', 'GST number likhein, naam, pata aur PAN apne aap bhar jayenge.'),
  gstFetching:  s('Fetching party details…', 'पार्टी विवरण लाया जा रहा है…', 'Party details aa rahi hain…'),
  gstAgain:     s('Fetch again', 'फिर से लाएं', 'Phir se laayein'),
  gstBad:       s('This GST number is not valid. Check it for a typo.', 'यह GST नंबर सही नहीं है। फिर से जांचें।', 'Yeh GST number sahi nahi hai. Phir se check karein.'),
  gstPay:       s('The GST lookup service needs a recharge. Enter the details by hand for now.', 'GST सेवा को रिचार्ज करना होगा। अभी विवरण खुद लिखें।', 'GST service ko recharge karna hoga. Abhi details khud likhein.'),
  gstInactive:  s('Check before billing: this GST number is', 'बिल बनाने से पहले जांचें: यह GST नंबर है', 'Bill se pehle check karein: yeh GST number hai'),
  credit:       s('Credit Settings', 'क्रेडिट सेटिंग'),
  terms:        s('Payment Terms', 'भुगतान शर्तें'),
  termsPh:      s('Select terms', 'शर्तें चुनें'),
  creditNotes:  s('Credit Notes (optional)', 'क्रेडिट नोट (वैकल्पिक)'),
  creditNotesPh:s('Enter payment instructions', 'भुगतान निर्देश लिखें'),
  dueRem:       s('Payment due reminder', 'भुगतान देय रिमाइंडर'),
  limitRem:     s('Credit limit exceeded reminder', 'क्रेडिट सीमा पार होने पर रिमाइंडर'),
  holderPh:     s('Enter account holder name', 'खाताधारक का नाम लिखें'),
  accountPh:    s('Enter account number', 'खाता संख्या लिखें'),
  confirmAcc:   s('Confirm Account Number', 'खाता संख्या दोबारा लिखें'),
  confirmPh:    s('Re-enter account number', 'खाता संख्या फिर से लिखें'),
  ifscPh:       s('Enter IFSC code', 'IFSC कोड लिखें'),
  bankPh:       s('Enter bank name', 'बैंक का नाम लिखें'),
  branchName:   s('Branch Name', 'शाखा का नाम'),
  branchPh:     s('Enter branch name', 'शाखा का नाम लिखें'),
  accType:      s('Account Type', 'खाता प्रकार'),
  accTypePh:    s('Select account type', 'खाता प्रकार चुनें'),
  bankNote:     s('Account number and confirmation required only if adding a bank account.', 'खाता संख्या केवल बैंक खाता जोड़ते समय ज़रूरी है।'),
  accMismatch:  s('The two bank account numbers do not match.', 'दोनों खाता संख्याएँ मेल नहीं खातीं।', 'Dono account number match nahi ho rahe.'),
  accNeeded:    s('Enter the bank account number.', 'बैंक खाता संख्या लिखें।', 'Bank account number likhein.'),
  customTitle:  s('Custom Fields', 'कस्टम फ़ील्ड'),
  noCustom:     s('No custom fields configured.', 'कोई कस्टम फ़ील्ड नहीं है।'),
  saveParty:    s('Save Party', 'पार्टी सेव करें'),
};

// Stored in English whatever the screen language, so reports group correctly.
const CHANNELS = ['WhatsApp', 'Phone call', 'Email', 'SMS'];
const DEPARTMENTS = ['Purchase', 'Marketing', 'Accounts', 'HR', 'Administration', 'IT', 'Other'];
const TERMS = ['Advance payment', '50% advance, balance on delivery', 'On delivery', 'Net 7 days', 'Net 15 days', 'Net 30 days', 'Net 45 days', 'Net 60 days'];
const ACCOUNT_TYPES = ['Savings', 'Current', 'Cash credit', 'Overdraft'];

const newId = (prefix) => `${prefix}${Math.random().toString(36).slice(2, 9)}`;
const blankBank = () => ({ holderName: '', accountNumber: '', confirmNumber: '', ifsc: '', bankName: '', branch: '', accountType: '', upiId: '' });
const bankStarted = (b) => ['holderName', 'accountNumber', 'confirmNumber', 'ifsc', 'bankName', 'branch', 'accountType', 'upiId']
  .some((k) => String(b[k] || '').trim());

// One delivery address. `id` is only for React keys and for the server to keep
// rows apart; the address itself is what matters.
const blankShipAddr = () => ({
  id: newId('sa'), label: '', address: '', contactName: '', phone: '', isDefault: false,
});

const blankContact = (isPrimary = false) => ({
  id: newId('cp'), name: '', department: '', designation: '', phone: '', email: '',
  whatsapp: '', whatsappSame: false, dateOfBirth: '', isPrimary,
});

const blankPartyForm = (type) => ({
  name: '', phone: '', altPhone: '', email: '',
  logoUrl: '', whatsapp: '', website: '', preferredChannel: '', vendorCode: '',
  openingBalance: '', openingBalanceType: 'to_collect', openingBalanceDate: '',
  gstNo: '', pan: '',
  partyType: type,
  accountGroup: type === 'vendor' ? 'sundry_creditors' : 'sundry_debtors',
  category: '',
  billingStreet: '', billingPincode: '', billingCity: '', billingState: '', billingCountry: 'India',
  shippingSameAsBilling: true,
  shippingAddresses: [],
  creditPeriodDays: '', creditLimit: '', paymentTerms: '', creditNotes: '',
  paymentDueReminder: false, creditLimitReminder: false,
  contactPersons: [blankContact(true), blankContact()],
  dateOfBirth: '', businessAnniversary: '', weddingAnniversary: '', dateReminders: false,
  bankAccounts: [blankBank()],
  customFields: [],
});

// The invoice, the printed bill and every report read ONE address line, so the
// separate boxes are joined back into it. India is left out: it is on no bill today.
const joinAddress = (f) => {
  const country = f.billingCountry.trim();
  return [
    f.billingStreet.trim(), f.billingCity.trim(),
    [f.billingState.trim(), f.billingPincode.trim()].filter(Boolean).join(' - '),
    country.toLowerCase() === 'india' ? '' : country,
  ].filter(Boolean).join(', ');
};

// Address boxes for a saved party. The parts are used only while they still add
// up to the saved address; if it was changed elsewhere (phone app, upload), the
// whole line is shown in the street box so nothing is lost or repeated.
const addressParts = (p) => {
  const line = p.billingAddress || p.address || '';
  const parts = {
    billingStreet: p.billingStreet || '', billingPincode: p.billingPincode || '',
    billingCity: p.billingCity || '', billingState: p.billingState || '',
    billingCountry: p.billingCountry || 'India',
  };
  return joinAddress(parts) === line ? parts
    : { billingStreet: line, billingPincode: '', billingCity: '', billingState: '', billingCountry: 'India' };
};

const contactRows = (p) => {
  const rows = (Array.isArray(p.contactPersons) ? p.contactPersons : [])
    .map((c) => {
      const row = blankContact();
      Object.keys(row).forEach((k) => { if (c[k] != null) row[k] = c[k]; });
      return row;
    });
  // The single name is what older screens write, so it wins for the primary row.
  if (!rows.length) return [{ ...blankContact(true), name: p.contactPersonName || '' }];
  const primary = Math.max(0, rows.findIndex((c) => c.isPrimary));
  return rows.map((c, i) => ({ ...c, isPrimary: i === primary, name: i === primary ? (p.contactPersonName || c.name) : c.name }));
};

const formFromParty = (p) => {
  const type = p.type === 'vendor' ? 'vendor' : 'client';
  const billing = p.billingAddress || p.address || '';
  const own = p.shippingAddress && p.shippingAddress !== billing;
  const form = blankPartyForm(type);
  ['name', 'phone', 'altPhone', 'email', 'logoUrl', 'whatsapp', 'website', 'preferredChannel', 'vendorCode',
    'openingBalanceDate', 'gstNo', 'pan', 'category', 'paymentTerms', 'creditNotes',
    'dateOfBirth', 'businessAnniversary', 'weddingAnniversary'].forEach((k) => { form[k] = p[k] || ''; });
  ['paymentDueReminder', 'creditLimitReminder', 'dateReminders'].forEach((k) => { form[k] = !!p[k]; });
  return {
    ...form,
    ...addressParts(p),
    openingBalance: p.openingBalance != null ? String(p.openingBalance) : '',
    openingBalanceType: p.openingBalanceType || 'to_collect',
    accountGroup: p.accountGroup || form.accountGroup,
    // Only "same as billing" when they genuinely match — otherwise editing
    // would tick the box and overwrite a real shipping address on save.
    shippingSameAsBilling: !own,
    // Parties saved before the list existed have one address in
    // `shippingAddress`; it becomes the first row so nothing is lost.
    shippingAddresses: Array.isArray(p.shippingAddresses) && p.shippingAddresses.length
      ? p.shippingAddresses.map((a, i) => ({ ...blankShipAddr(), ...a, isDefault: a.isDefault || (i === 0 && !p.shippingAddresses.some((x) => x.isDefault)) }))
      : (own ? [{ ...blankShipAddr(), address: p.shippingAddress, isDefault: true }] : []),
    creditPeriodDays: p.creditPeriodDays ?? '',
    creditLimit: p.creditLimit ?? '',
    contactPersons: contactRows(p),
    bankAccounts: Array.isArray(p.bankAccounts) && p.bankAccounts.length
      ? p.bankAccounts.map((b) => ({ ...blankBank(), ...b, confirmNumber: b.accountNumber || '' }))
      : [blankBank()],
    customFields: Array.isArray(p.customFields) ? p.customFields : [],
  };
};

function Card({ title, right, children, testid }) {
  return (
    <section className="pf-card" data-testid={testid}>
      <div className="pf-card-head"><h3>{title}</h3>{right}</div>
      {children}
    </section>
  );
}

// A <label> around the control, so clicking the words reaches the box.
function Field({ label, required, wide, children }) {
  return (
    <label className={`pf-field${wide ? ' pf-wide' : ''}`}>
      <span className="pf-label">{label}{required ? ' *' : ''}</span>
      {children}
    </label>
  );
}

function Check({ checked, onChange, label, boxed }) {
  return (
    <label className={`pf-check${boxed ? ' pf-boxed' : ''}`}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

function Choice({ value, onChange, options, placeholder }) {
  // A value saved earlier that is not on the list stays selectable.
  const all = value && !options.includes(value) ? [value, ...options] : options;
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{placeholder}</option>
      {all.map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );
}

export function PartyFormModal({ type, t, onClose, onCreated, onSavedAndNew, party: editing }) {
  const f = useT(PARTY_FORM_TEXT);
  const isEdit = !!editing;
  const [form, setForm] = useState(() => (editing ? formFromParty(editing) : blankPartyForm(type)));
  const [saving, setSaving] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [error, setError] = useState('');
  const [gstBusy, setGstBusy] = useState(false);
  const [gstNote, setGstNote] = useState(null);
  const [states, setStates] = useState([]);
  const [groups, setGroups] = useState([]);

  // Reuse the invoice module's GST state list rather than duplicating it here.
  // The state in the GSTIN's first two digits is shown as live confirmation
  // that the number was typed correctly.
  useEffect(() => {
    accountingApi.invoiceDefaults('invoice')
      .then((d) => setStates(d?.states || []))
      .catch(() => setStates([]));
    accountingApi.partyGroups()
      .then((g) => setGroups(Array.isArray(g) ? g : []))
      .catch(() => setGroups([]));
  }, []);
  const stateMap = useMemo(() => Object.fromEntries(states.map((x) => [x.code, x.name])), [states]);
  const gstState = stateMap[String(form.gstNo || '').slice(0, 2)] || null;

  const isClient = form.partyType === 'client';
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  // The party's details come from the GSTIN as soon as all 15 characters are in.
  // An answered number is not asked for twice, as every lookup may be charged for;
  // "Fetch again" is there for one that failed.
  const gstNow = useRef(form.gstNo);
  const gstAnswers = useRef(new Map());
  const gstFilled = useRef({});
  const fetchGstin = async (gstin) => {
    if (!GSTIN_RE.test(gstin)) { setGstNote({ ok: false, text: f('gstBad') }); return; }
    setGstBusy(true); setGstNote(null);
    let note;
    try {
      const r = gstAnswers.current.get(gstin) || await accountingApi.gstinLookup(gstin);
      if (r.ok) gstAnswers.current.set(gstin, r);
      if (gstNow.current !== gstin) return; // another number was typed meanwhile
      const d = r.data || {};
      if (r.valid) {
        // Taken now: React may run the update below after the ref has moved on.
        const before = gstFilled.current;
        // The PAN sits inside the GSTIN whether or not a provider answered.
        const found = partyFromGstin(gstin, r.ok ? d : {}, stateMap[gstin.slice(0, 2)]);
        gstFilled.current = found;
        setForm((prev) => fillParty(prev, found, before));
      }
      if (r.ok && d._matched === false) {
        // The provider answered with nothing that looked like a name or an
        // address. Name the fields it DID send: they are what fixes the mapping.
        note = { ok: false, text: `Provider replied but sent no recognisable name or address. Fields received: ${(d._keys || []).join(', ') || 'none'}` };
      } else if (r.ok && d.status && !/^active$/i.test(d.status.trim())) {
        note = { ok: false, text: `${f('gstInactive')} ${d.status}` };
      } else if (r.ok) {
        note = { ok: true, text: ['✓ ' + (d.tradeName || d.legalName || 'Found'), d.status, d.registrationType].filter(Boolean).join(' · ') };
      } else if (r.valid === false) note = { ok: false, text: f('gstBad') };
      else if (!r.configured) note = { ok: false, text: 'Auto-fetch is not set up yet — enter the details below.' };
      else note = { ok: false, text: /\b402\b/.test(r.error || '') ? f('gstPay') : (r.error || 'Could not fetch details.') };
    } catch (e) {
      note = { ok: false, text: describeError(e, 'Could not fetch details.') };
    } finally {
      if (gstNow.current === gstin) { setGstBusy(false); setGstNote(note || null); }
    }
  };
  const typeGstin = (raw) => {
    const gstin = raw.toUpperCase().replace(/\s/g, '').slice(0, 15);
    if (gstin === gstNow.current) return;
    gstNow.current = gstin;
    set('gstNo', gstin);
    setGstBusy(false); setGstNote(null);
    if (gstin.length === 15) fetchGstin(gstin);
  };

  const setRow = (list, i, patch) => setForm((prev) => ({
    ...prev, [list]: prev[list].map((row, idx) => (idx === i ? { ...row, ...patch } : row)),
  }));
  const addRow = (list, row) => setForm((prev) => ({ ...prev, [list]: [...prev[list], row] }));
  const removeRow = (list, i) => setForm((prev) => ({ ...prev, [list]: prev[list].filter((_, idx) => idx !== i) }));

  const makePrimary = (i) => setForm((prev) => ({
    ...prev, contactPersons: prev.contactPersons.map((c, idx) => ({ ...c, isPrimary: idx === i })),
  }));
  const removeContact = (i) => setForm((prev) => {
    const rest = prev.contactPersons.filter((_, idx) => idx !== i);
    if (rest.length && !rest.some((c) => c.isPrimary)) rest[0] = { ...rest[0], isPrimary: true };
    return { ...prev, contactPersons: rest };
  });

  const pickLogo = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) { showToast(f('logoType'), 'error'); return; }
    setLogoBusy(true);
    try {
      const up = await uploadApi.upload(file, 'photo');
      set('logoUrl', up.url);
    } catch (err) {
      showToast(describeError(err, t('failed')), 'error');
    } finally { setLogoBusy(false); }
  };

  const setShipAddr = (i, k, v) => setForm((f) => ({
    ...f, shippingAddresses: f.shippingAddresses.map((a, idx) => (idx === i ? { ...a, [k]: v } : a)),
  }));
  const addShipAddr = () => setForm((f) => ({
    ...f,
    shippingSameAsBilling: false,
    shippingAddresses: [...f.shippingAddresses, { ...blankShipAddr(), isDefault: !f.shippingAddresses.length }],
  }));
  const removeShipAddr = (i) => setForm((f) => {
    const rest = f.shippingAddresses.filter((_, idx) => idx !== i);
    // Removing the default promotes the first one left — a list with no default
    // would leave new invoices with no address to prefill.
    if (rest.length && !rest.some((a) => a.isDefault)) rest[0] = { ...rest[0], isDefault: true };
    return { ...f, shippingAddresses: rest };
  });
  const makeDefaultShipAddr = (i) => setForm((f) => ({
    ...f, shippingAddresses: f.shippingAddresses.map((a, idx) => ({ ...a, isDefault: idx === i })),
  }));

  const build = () => {
    const billing = joinAddress(form);
    // Rows the user opened but never typed an address into are not addresses.
    const addrs = form.shippingSameAsBilling
      ? []
      : form.shippingAddresses.filter((a) => a.address.trim());
    const defaultAddr = (addrs.find((a) => a.isDefault) || addrs[0] || {}).address || '';
    // Everyone actually filled in; if the primary row was left empty the first
    // real contact takes its place.
    const contacts = form.contactPersons
      .map((c) => ({ ...c, name: c.name.trim(), phone: c.phone.trim(), email: c.email.trim(), whatsapp: (c.whatsappSame ? c.phone : c.whatsapp).trim() }))
      .filter((c) => c.name || c.phone || c.email || c.whatsapp);
    if (contacts.length && !contacts.some((c) => c.isPrimary)) contacts[0].isPrimary = true;
    return {
      partyType: form.partyType, // decides clients vs vendors, server-side
      name: form.name.trim(),
      phone: form.phone.trim(),
      altPhone: form.altPhone.trim(),
      email: form.email.trim(),
      logoUrl: form.logoUrl,
      whatsapp: form.whatsapp.trim(),
      website: form.website.trim(),
      preferredChannel: form.preferredChannel,
      vendorCode: form.vendorCode.trim(),
      openingBalance: round2(Number(form.openingBalance) || 0),
      openingBalanceType: form.openingBalanceType,
      openingBalanceDate: form.openingBalanceDate || null,
      gstNo: form.gstNo.trim().toUpperCase(),
      gstState: gstState || null,
      pan: form.pan.trim().toUpperCase(),
      accountGroup: form.accountGroup,
      category: form.category.trim(),
      // `address` stays the single-line field the invoice form, the party list
      // and every existing screen read; billingAddress is kept in step with it.
      address: billing,
      billingAddress: billing,
      billingStreet: form.billingStreet.trim(),
      billingPincode: form.billingPincode.trim(),
      billingCity: form.billingCity.trim(),
      billingState: form.billingState,
      billingCountry: form.billingCountry.trim(),
      // `shippingAddress` keeps holding the DEFAULT one, because the invoice
      // form, the printed document and every report read that single field.
      shippingAddress: form.shippingSameAsBilling ? billing : defaultAddr.trim(),
      shippingAddresses: addrs.map((a) => ({
        id: a.id, label: (a.label || '').trim(), address: a.address.trim(),
        contactName: (a.contactName || '').trim(), phone: (a.phone || '').trim(),
        ...(a.gstNo ? { gstNo: a.gstNo } : {}),
        isDefault: !!a.isDefault,
      })),
      shippingSameAsBilling: !!form.shippingSameAsBilling,
      creditPeriodDays: form.creditPeriodDays === '' ? null : Number(form.creditPeriodDays),
      creditLimit: form.creditLimit === '' ? null : round2(Number(form.creditLimit) || 0),
      paymentTerms: form.paymentTerms,
      creditNotes: form.creditNotes.trim(),
      paymentDueReminder: form.paymentDueReminder,
      creditLimitReminder: form.creditLimitReminder,
      contactPersons: contacts,
      contactPersonName: (contacts.find((c) => c.isPrimary) || {}).name || '',
      dateOfBirth: form.dateOfBirth || null,
      businessAnniversary: form.businessAnniversary || null,
      weddingAnniversary: form.weddingAnniversary || null,
      dateReminders: form.dateReminders,
      // Drop rows the user opened but never filled in; the re-typed number is
      // only a check, never stored.
      bankAccounts: form.bankAccounts.filter(bankStarted).map(({ confirmNumber: _c, ...b }) => b),
      customFields: form.customFields.filter((c) => c.name.trim()),
      // status / createdAt / createdBy are stamped server-side.
    };
  };

  const problem = () => {
    if (!form.name.trim()) return t('nameReq');
    if (form.bankAccounts.some((b) => (b.accountNumber || '').trim() !== (b.confirmNumber || '').trim())) return f('accMismatch');
    // Older parties may hold a bank with no number; do not block editing those.
    if (!isEdit && form.bankAccounts.some((b) => bankStarted(b) && !b.accountNumber.trim())) return f('accNeeded');
    return '';
  };

  const save = async (andNew) => {
    const stop = problem();
    if (stop) { setError(stop); showToast(stop, 'error'); return; }
    setSaving(true);
    setError('');
    try {
      const created = isEdit
        ? await accountingApi.updateParty(editing.id, form.partyType, build())
        : await accountingApi.createParty(build());
      if (created && created.groupChangeBlocked) showToast(created.groupChangeBlocked, 'error');
      if (andNew) {
        onSavedAndNew?.(created, form.partyType);
        showToast('✅ ' + t('savedNew'), 'success');
        setForm(blankPartyForm(form.partyType));
        gstNow.current = ''; gstFilled.current = {};
        setGstBusy(false); setGstNote(null);
      } else {
        showToast('✅ ' + (isEdit ? t('partySaved') : (isClient ? t('addCustomer') : t('addSupplier'))), 'success');
        onCreated(created, form.partyType);
      }
    } catch (err) {
      const msg = describeError(err, t('failed'));
      setError(msg);
      showToast(msg, 'error');
    } finally { setSaving(false); }
  };

  const setPartyType = (nextType) => setForm((prev) => ({
    ...prev,
    partyType: nextType,
    // Only re-default the group if it is still the other type's default —
    // never clobber a deliberate choice.
    accountGroup: (prev.accountGroup === 'sundry_debtors' || prev.accountGroup === 'sundry_creditors')
      ? (nextType === 'vendor' ? 'sundry_creditors' : 'sundry_debtors')
      : prev.accountGroup,
  }));

  const setSameAsBilling = (same) => setForm((prev) => ({
    ...prev,
    shippingSameAsBilling: same,
    // Unticking with nothing in the list opens one row, so there is somewhere
    // to type instead of an empty panel.
    shippingAddresses: same || prev.shippingAddresses.length
      ? prev.shippingAddresses
      : [{ ...blankShipAddr(), isDefault: true }],
  }));

  const text = (key, placeholder, extra = {}) => (
    <input className="input" value={form[key]} onChange={(e) => set(key, e.target.value)} placeholder={placeholder} {...extra} />
  );
  const date = (key) => <input className="input" type="date" value={form[key]} onChange={(e) => set(key, e.target.value)} />;

  return (
    <div className="pf-page" role="dialog" aria-modal="true" aria-label={isEdit ? t('editParty') : f('title')}>
      <form className="pf-form" noValidate onSubmit={(e) => { e.preventDefault(); if (!saving && !logoBusy) save(false); }}>
        <header className="pf-title">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label={t('back')}><Icon name="ArrowLeft" /></button>
          <h2>{isEdit ? t('editParty') : f('title')}</h2>
        </header>

        <Card title={f('company')}>
          <div className="pf-grid">
            <Field label={f('gstTop')} wide>
              <input className="input" value={form.gstNo} placeholder={f('gstinPh')} autoComplete="off" spellCheck={false} onChange={(e) => typeGstin(e.target.value)} />
            </Field>
            <div className="pf-field pf-wide pf-gst" role="status">
              {gstBusy ? <span className="pf-note">{f('gstFetching')}</span> : <>
                {gstNote ? <span className={gstNote.ok ? 'pf-ok' : 'pf-warn'}>{gstNote.text}</span> : !form.gstNo && <span className="pf-note">{f('gstHint')}</span>}
                {!gstNote?.ok && gstState && <span className="pf-ok">✓ {t('stateFromGst')}: {gstState}</span>}
                {!gstNote?.ok && form.gstNo.length === 15 && <button type="button" className="pf-link" onClick={() => fetchGstin(form.gstNo)}>{f('gstAgain')}</button>}
              </>}
            </div>
            <div className="pf-field">
              <span className="pf-label">{f('logo')}</span>
              <div className="pf-boxed">
                <label className="pf-logo">
                  {form.logoUrl && <img src={form.logoUrl} alt="" />}
                  <span>{logoBusy ? f('uploading') : (form.logoUrl ? f('changeLogo') : f('logoHint'))}</span>
                  <input type="file" accept="image/jpeg,image/png" aria-label={f('logo')} onChange={pickLogo} disabled={logoBusy} />
                </label>
                {form.logoUrl && <button type="button" className="pf-link" onClick={() => set('logoUrl', '')}>{t('remove')}</button>}
              </div>
            </div>
            <div className="pf-field" role="radiogroup" aria-label={t('partyType')}>
              <span className="pf-label">{t('partyType')} *</span>
              <div className="pf-boxed">
                {[['client', t('customer')], ['vendor', t('supplier')]].map(([value, label]) => (
                  <label key={value} className="pf-check">
                    <input type="radio" name="partyType" checked={form.partyType === value} onChange={() => setPartyType(value)} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>
            <Field label={f('nameLabel')} required>{text('name', f('namePh'), { autoFocus: true })}</Field>
            <Field label={t('category')}>{text('category', f('categoryPh'), { list: 'pf-categories' })}</Field>

            <Field label={f('phone')}>{text('phone', f('phonePh'), { inputMode: 'tel' })}</Field>
            <Field label={f('email')}>{text('email', f('emailPh'), { type: 'email' })}</Field>
            <Field label={f('whatsapp')}>{text('whatsapp', f('whatsappPh'), { inputMode: 'tel' })}</Field>
            <Field label={f('website')}>{text('website', 'https://', { inputMode: 'url' })}</Field>

            <Field label={f('channel')} wide>
              <Choice value={form.preferredChannel} onChange={(v) => set('preferredChannel', v)} options={CHANNELS} placeholder={f('channelPh')} />
            </Field>
            <Field label={f('vendorCode')} wide>{text('vendorCode', f('vendorCodePh'))}</Field>

            {/* Not on the Figma screen, but in use today, so they stay. */}
            <Field label={f('altPhone')} wide>{text('altPhone', f('altPhonePh'), { inputMode: 'tel' })}</Field>
            <Field label={t('accountGroup')} required wide>
              <select className="input" value={form.accountGroup} title={t('groupHint')} onChange={(e) => set('accountGroup', e.target.value)}>
                {groups
                  .filter((g) => g.for === 'both' || g.for === form.partyType)
                  .map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
              </select>
            </Field>
          </div>
          <datalist id="pf-categories">{['Wholesale', 'Retail', 'Corporate'].map((c) => <option key={c} value={c} />)}</datalist>
        </Card>

        <Card title={t('contactSec')} testid="contact-persons">
          <div className="pf-row">
            <p className="pf-note">{f('contactHint')}</p>
            <button type="button" className="btn pf-soft" onClick={() => addRow('contactPersons', blankContact(!form.contactPersons.length))}>{f('addContact')}</button>
          </div>
          {form.contactPersons.map((c, i) => {
            const put = (key) => (e) => setRow('contactPersons', i, { [key]: e.target.value });
            return (
              <div key={c.id} className="pf-inner" data-testid="contact-person">
                <div className="pf-row">
                  <h4>{f('contactN')} {i + 1}</h4>
                  <div className="pf-row-actions">
                    <label className="pf-check pf-accent">
                      <input type="radio" name="primaryContact" checked={c.isPrimary} onChange={() => makePrimary(i)} />
                      <span>{f('primary')}</span>
                    </label>
                    <button type="button" className="pf-link" onClick={() => removeContact(i)}>{t('remove')}</button>
                  </div>
                </div>
                <div className="pf-grid">
                  <Field label={t('contactName')}><input className="input" value={c.name} onChange={put('name')} placeholder={f('fullName')} /></Field>
                  <Field label={f('department')}><input className="input" list="pf-departments" value={c.department} onChange={put('department')} placeholder={f('departmentPh')} /></Field>
                  <Field label={f('designation')}><input className="input" value={c.designation} onChange={put('designation')} placeholder="e.g. Purchase Manager" /></Field>
                  <Field label={f('cMobile')}><input className="input" inputMode="tel" value={c.phone} onChange={put('phone')} placeholder={f('cMobilePh')} /></Field>
                  <Field label={f('cEmail')}><input className="input" type="email" value={c.email} onChange={put('email')} placeholder={f('cEmailPh')} /></Field>
                  <Field label={f('cWhatsapp')}><input className="input" inputMode="tel" value={c.whatsappSame ? c.phone : c.whatsapp} disabled={c.whatsappSame} onChange={put('whatsapp')} placeholder={f('whatsappPh')} /></Field>
                  <Field label={f('cDob')}><input className="input" type="date" value={c.dateOfBirth} onChange={put('dateOfBirth')} /></Field>
                  <div className="pf-field">
                    <span className="pf-label">{f('waPref')}</span>
                    <Check boxed checked={c.whatsappSame} onChange={(on) => setRow('contactPersons', i, { whatsappSame: on })} label={f('waSame')} />
                  </div>
                </div>
              </div>
            );
          })}
          <p className="pf-note">{f('departments')}</p>
          <datalist id="pf-departments">{DEPARTMENTS.map((d) => <option key={d} value={d} />)}</datalist>
        </Card>

        <Card title={f('dates')}>
          <div className="pf-grid">
            <Field label={f('ownerDob')}>{date('dateOfBirth')}</Field>
            <Field label={f('bizAnniv')}>{date('businessAnniversary')}</Field>
            <Field label={f('wedAnniv')}>{date('weddingAnniversary')}</Field>
            <div className="pf-field">
              <span className="pf-label">{f('reminders')}</span>
              <Check boxed checked={form.dateReminders} onChange={(on) => set('dateReminders', on)} label={f('dateRem')} />
            </div>
          </div>
        </Card>

        <Card title={f('address')}>
          <div className="pf-grid">
            <Field label={t('billingAddress')} wide>{text('billingStreet', f('streetPh'))}</Field>
            <div className="pf-field pf-wide">
              <span className="pf-label">{t('shippingAddress')}</span>
              <Check boxed checked={form.shippingSameAsBilling} onChange={setSameAsBilling} label={t('sameAsBilling')} />
            </div>
            <Field label={f('pincode')}>{text('billingPincode', f('pincodePh'), { inputMode: 'numeric', maxLength: 12 })}</Field>
            <Field label={f('city')}>{text('billingCity', f('cityPh'))}</Field>
            <Field label={f('state')}>
              <Choice value={form.billingState} onChange={(v) => set('billingState', v)} options={states.map((x) => x.name)} placeholder={f('statePh')} />
            </Field>
            <Field label={f('country')}>{text('billingCountry', 'India')}</Field>
          </div>
          {!form.shippingSameAsBilling && (
            <div data-testid="ship-addr-list">
              {form.shippingAddresses.map((a, i) => (
                <div key={a.id} data-testid="ship-addr" className="pf-inner">
                  <div className="pf-row">
                    <h4>{t('shippingAddress')} {i + 1}</h4>
                    <div className="pf-row-actions">
                      <label className="pf-check pf-accent">
                        <input type="radio" name="defaultShipAddr" checked={!!a.isDefault} onChange={() => makeDefaultShipAddr(i)} />
                        <span>{t('setDefault')}</span>
                      </label>
                      <button type="button" className="pf-link" title="Remove this address" onClick={() => removeShipAddr(i)}>{t('remove')}</button>
                    </div>
                  </div>
                  <div className="pf-grid">
                    <Field label={t('addrLabel')}><input className="input" value={a.label || ''} placeholder={t('addrLabelHint')} onChange={(e) => setShipAddr(i, 'label', e.target.value)} /></Field>
                    <Field label={t('contactName')}><input className="input" value={a.contactName || ''} placeholder={f('fullName')} onChange={(e) => setShipAddr(i, 'contactName', e.target.value)} /></Field>
                    <Field label={t('phone')} wide><input className="input" inputMode="tel" value={a.phone || ''} placeholder={f('cMobilePh')} onChange={(e) => setShipAddr(i, 'phone', e.target.value)} /></Field>
                    <label className="pf-field pf-full">
                      <span className="pf-label">{t('shippingAddress')}</span>
                      <textarea className="input" rows={2} value={a.address} placeholder="Street, city, PIN" onChange={(e) => setShipAddr(i, 'address', e.target.value)} />
                    </label>
                  </div>
                </div>
              ))}
              <p className="pf-note">{t('defaultAddrHint')}</p>
            </div>
          )}
          <button type="button" className="btn pf-soft" onClick={addShipAddr}>{f('addShipping')}</button>
        </Card>

        <Card title={f('tax')}>
          <div className="pf-grid">
            <Field label={t('panNumber')}>
              <input className="input" value={form.pan} maxLength={10} placeholder={f('panPh')} onChange={(e) => set('pan', e.target.value.toUpperCase())} />
            </Field>
            <div className="pf-field">
              <span className="pf-label">{t('openingBalance')}</span>
              <div className="pf-pair">
                <input className="input" type="number" step="0.01" aria-label={t('openingBalance')} value={form.openingBalance} placeholder="₹ 0" onChange={(e) => set('openingBalance', e.target.value)} />
                <select className="input" aria-label={`${t('toCollect')} / ${t('toPay')}`} value={form.openingBalanceType} onChange={(e) => set('openingBalanceType', e.target.value)}>
                  <option value="to_collect">{t('toCollect')}</option>
                  <option value="to_pay">{t('toPay')}</option>
                </select>
              </div>
            </div>
            <Field label={f('asOn')}>{date('openingBalanceDate')}</Field>
          </div>
        </Card>

        <Card title={f('credit')}>
          <div className="pf-grid">
            <Field label={`${t('creditPeriod')} (${t('days')})`}>{text('creditPeriodDays', '30', { type: 'number', min: 0 })}</Field>
            <Field label={t('creditLimit')}>{text('creditLimit', '₹ 0', { type: 'number', min: 0, step: '0.01' })}</Field>
            <Field label={f('terms')}>
              <Choice value={form.paymentTerms} onChange={(v) => set('paymentTerms', v)} options={TERMS} placeholder={f('termsPh')} />
            </Field>
            <Field label={f('creditNotes')}>{text('creditNotes', f('creditNotesPh'))}</Field>
          </div>
          <div className="pf-row pf-start">
            <Check checked={form.paymentDueReminder} onChange={(on) => set('paymentDueReminder', on)} label={f('dueRem')} />
            <Check checked={form.creditLimitReminder} onChange={(on) => set('creditLimitReminder', on)} label={f('limitRem')} />
          </div>
        </Card>

        <Card title={t('bankSec')}>
          {form.bankAccounts.map((b, i) => {
            const put = (key) => (e) => setRow('bankAccounts', i, { [key]: e.target.value });
            return (
              <div key={i} className={i ? 'pf-inner' : undefined} data-testid="bank-account">
                <div className="pf-grid">
                  <Field label={t('holderName')}><input className="input" value={b.holderName || ''} onChange={put('holderName')} placeholder={f('holderPh')} /></Field>
                  <Field label={t('accountNumber')} required><input className="input" inputMode="numeric" autoComplete="off" value={b.accountNumber || ''} onChange={put('accountNumber')} placeholder={f('accountPh')} /></Field>
                  <Field label={f('confirmAcc')} required><input className="input" inputMode="numeric" autoComplete="off" value={b.confirmNumber || ''} onChange={put('confirmNumber')} placeholder={f('confirmPh')} /></Field>
                  <Field label={t('ifsc')}><input className="input" value={b.ifsc || ''} onChange={(e) => setRow('bankAccounts', i, { ifsc: e.target.value.toUpperCase() })} placeholder={f('ifscPh')} /></Field>
                  <Field label={t('bankName')}><input className="input" value={b.bankName || ''} onChange={put('bankName')} placeholder={f('bankPh')} /></Field>
                  <Field label={f('branchName')}><input className="input" value={b.branch || ''} onChange={put('branch')} placeholder={f('branchPh')} /></Field>
                  <Field label={f('accType')}>
                    <Choice value={b.accountType || ''} onChange={(v) => setRow('bankAccounts', i, { accountType: v })} options={ACCOUNT_TYPES} placeholder={f('accTypePh')} />
                  </Field>
                  <Field label="UPI ID"><input className="input" value={b.upiId || ''} onChange={put('upiId')} placeholder="example@upi" /></Field>
                </div>
                {(form.bankAccounts.length > 1 || bankStarted(b)) && (
                  <button type="button" className="pf-link" onClick={() => removeRow('bankAccounts', i)}>{t('remove')}</button>
                )}
              </div>
            );
          })}
          <p className="pf-note">{f('bankNote')}</p>
          <button type="button" className="btn pf-soft" onClick={() => addRow('bankAccounts', blankBank())}>{t('addBank')}</button>
        </Card>

        <Card title={f('customTitle')}>
          {!form.customFields.length && <p className="pf-note">{f('noCustom')}</p>}
          {form.customFields.map((c, i) => (
            <div key={i} className="pf-grid pf-custom">
              <Field label={t('fieldName')} wide><input className="input" value={c.name} placeholder="e.g. Referred By" onChange={(e) => setRow('customFields', i, { name: e.target.value })} /></Field>
              <Field label={t('fieldValue')}><input className="input" value={c.value} onChange={(e) => setRow('customFields', i, { value: e.target.value })} /></Field>
              <button type="button" className="pf-link" onClick={() => removeRow('customFields', i)}>{t('remove')}</button>
            </div>
          ))}
          <button type="button" className="btn pf-soft" onClick={() => addRow('customFields', { name: '', value: '' })}>{t('addCustom')}</button>
        </Card>

        <footer className="pf-actions">
          {error && <span className="pf-error" role="alert">{error}</span>}
          <button type="button" className="btn pf-soft" onClick={onClose}>{t('cancel')}</button>
          {!isEdit && <button type="button" className="btn pf-soft" onClick={() => save(true)} disabled={saving || logoBusy}>{t('saveAndNew')}</button>}
          <button type="submit" className="btn btn-primary" disabled={saving || logoBusy}>{saving ? t('adding') : f('saveParty')}</button>
        </footer>
      </form>
    </div>
  );
}
