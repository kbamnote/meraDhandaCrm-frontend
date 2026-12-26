import { useState } from 'react';
import { employeesApi, uploadApi } from '../../services/api';
import { showToast } from '../common/toast';
import { ZoomPhoto } from '../common/PhotoViewer';

export function EmployeePhotoInput({ label, value, onChange, disabled, onBusyChange }) {
  const [uploading, setUploading] = useState(false);
  const upload = async e => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) { showToast('Choose a JPG, PNG or WebP image up to 5 MB.', 'error'); return; }
    setUploading(true); onBusyChange?.(true);
    try { const result = await uploadApi.upload(file); onChange(result.url); }
    catch { showToast('Photo upload failed. Try again.', 'error'); }
    finally { setUploading(false); onBusyChange?.(false); }
  };
  return <div className="employee-photo-field"><ZoomPhoto src={value} alt={label} /><label className="btn btn-outline btn-sm">{uploading ? 'Uploading…' : label}<input aria-label={label} type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled || uploading} onChange={upload} /></label>{value && <button type="button" className="btn btn-ghost btn-xs" disabled={disabled || uploading} onClick={() => onChange('')}>Remove photo</button>}</div>;
}

const jobFields = [['company', 'Company', 'text'], ['designation', 'Designation', 'text'], ['fromDate', 'From date', 'date'], ['toDate', 'To date', 'date'], ['leavingReason', 'Reason for leaving', 'text'], ['responsibilities', 'Responsibilities', 'text']];
const familyFields = [['name', 'Name', 'text'], ['relationship', 'Relationship', 'text'], ['dob', 'Date of birth', 'date'], ['phone', 'Phone', 'tel'], ['occupation', 'Occupation', 'text']];
const uniqueId = () => `entry_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

export default function EmployeeExtras({ data, section, onSaved }) {
  const family = section === 'family', key = family ? 'members' : 'jobs';
  const current = data[section] || {}, rows = current[key] || [];
  const canEdit = data.can.sections.includes(section);
  const [draft, setDraft] = useState(null), [busy, setBusy] = useState(false), [photoBusy, setPhotoBusy] = useState(false);
  const edit = () => setDraft({ ...current, [key]: rows.map(row => ({ ...row })) });
  const change = (id, field, value) => setDraft(old => ({ ...old, [key]: old[key].map(row => row.id === id ? { ...row, [field]: value } : row) }));
  const save = async e => {
    e.preventDefault(); setBusy(true);
    try { await employeesApi.update(data.person.id, { [section]: draft, recordVersion: data.recordVersion || 0 }); setDraft(null); await onSaved(); showToast('Profile saved', 'success'); }
    catch (failure) { showToast(failure.response?.data?.error || 'Could not save. Try again.', 'error'); }
    finally { setBusy(false); }
  };
  const fields = family ? familyFields : jobFields;
  return <section className="card employee-extra"><div className="employee-section-heading"><div><h3>{family ? 'Family details & photos' : 'Previous job history'}</h3><p>{family ? 'Add family members, children’s birthdays and a family photograph.' : 'Keep previous employers, roles, employment dates and reasons for leaving.'}</p></div>{canEdit && !draft && <button className="btn btn-outline btn-sm" onClick={edit}>Edit {family ? 'family' : 'previous jobs'}</button>}</div>
    {draft ? <form onSubmit={save}>
      {family && <EmployeePhotoInput label="Upload family photo" value={draft.photoUrl} disabled={busy || photoBusy} onBusyChange={setPhotoBusy} onChange={photoUrl => setDraft(old => ({ ...old, photoUrl }))} />}
      <div className="employee-entry-list">{draft[key].map((row, index) => <fieldset key={row.id} className="employee-entry"><legend>{family ? 'Family member' : 'Previous job'} {index + 1}</legend><div className="emp-form">{fields.map(([field, label, type]) => <label key={field}>{label}<input className="input" aria-label={`${label} ${index + 1}`} type={type} maxLength={field === 'responsibilities' ? 1000 : field === 'leavingReason' ? 500 : field === 'phone' ? 20 : 120} required={family ? ['name', 'relationship'].includes(field) : ['company', 'designation'].includes(field)} value={row[field] || ''} onChange={e => change(row.id, field, e.target.value)} /></label>)}</div>{family && <EmployeePhotoInput label={`Upload member photo ${index + 1}`} value={row.photoUrl} disabled={busy || photoBusy} onBusyChange={setPhotoBusy} onChange={url => change(row.id, 'photoUrl', url)} />}<button type="button" className="btn btn-ghost btn-xs" disabled={busy || photoBusy} onClick={() => setDraft(old => ({ ...old, [key]: old[key].filter(item => item.id !== row.id) }))}>Remove {family ? 'member' : 'job'} {index + 1}</button></fieldset>)}</div>
      <div className="flex gap-2" style={{ flexWrap: 'wrap' }}><button type="button" className="btn btn-outline btn-sm" disabled={busy || photoBusy || draft[key].length >= (family ? 30 : 20)} onClick={() => setDraft(old => ({ ...old, [key]: [...old[key], { id: uniqueId() }] }))}>Add {family ? 'family member' : 'previous job'}</button><button className="btn btn-primary btn-sm" disabled={busy || photoBusy}>Save {family ? 'family' : 'job history'}</button><button type="button" className="btn btn-ghost btn-sm" disabled={busy || photoBusy} onClick={() => setDraft(null)}>Cancel</button></div>
    </form> : <>{family && <ZoomPhoto className="employee-family-photo" src={current.photoUrl} alt="Family photograph" />}{!rows.length ? <p>No {family ? 'family members' : 'previous jobs'} recorded yet.</p> : <div className="employee-entry-list">{rows.map(row => <article className="employee-entry employee-entry-view" key={row.id}><ZoomPhoto className="emp-photo emp-small" src={row.photoUrl} alt={row.name || ''} /><dl className="emp-facts">{fields.map(([field, label]) => <div key={field}><dt>{label}</dt><dd>{row[field] || '—'}</dd></div>)}</dl></article>)}</div>}</>}
  </section>;
}
