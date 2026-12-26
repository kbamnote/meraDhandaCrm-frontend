import { ZoomPhoto } from '../common/PhotoViewer';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../../context/AuthContext';
import { loadPdfMake } from '../common/pdfMakeLoader';
import { showToast } from '../common/toast';
import { EMPLOYEE_TEXT } from './text';

export function passportSections(data) {
  const facts = (section, keys) => keys.map(key => [EMPLOYEE_TEXT[key]?.en || key, data[section]?.[key] || '—']);
  return [
    { title: 'Personal information', rows: facts('personal', ['dob', 'marriageAnniversary', 'gender', 'bloodGroup', 'maritalStatus', 'guardianName', 'phone', 'email', 'address', 'emergencyName', 'emergencyPhone']) },
    { title: 'Employment information', rows: [['Employee ID', data.person.employeeId || '—'], ['Designation', data.person.designation || data.person.role], ['Department', data.person.department || '—'], ['Reports to', data.person.reportsTo || '—'], ...facts('employment', ['joiningDate', 'confirmationDate', 'employmentType', 'workLocation', 'qualification', 'experience'])] },
    ...(data.family?.members || []).map(row => ({ title: `${row.name} · ${row.relationship}`, photo: row.photoUrl, rows: [['Date of birth', row.dob || '—'], ['Phone', row.phone || '—'], ['Occupation', row.occupation || '—']] })),
    ...(data.career?.jobs || []).map(row => ({ title: `${row.company} · ${row.designation}`, rows: [['From', row.fromDate || '—'], ['To', row.toDate || '—'], ['Reason for leaving', row.leavingReason || '—'], ['Responsibilities', row.responsibilities || '—']] })),
    ...(['exitReason', 'reasonDetail', 'resignedOn', 'lastDay', 'settlement'].some(key => data.exit?.[key]) ? [{ title: 'Joining / Exit record', rows: facts('exit', ['exitReason', 'reasonDetail', 'resignedOn', 'lastDay', 'settlement']) }] : []),
    { title: 'Employee documents', rows: (data.documents || []).map(row => [row.docType, row.name || '—']) },
  ];
}

function imageForPdf(url) {
  return new Promise(resolve => {
    if (!url) { resolve(null); return; }
    const image = new Image(); image.crossOrigin = 'anonymous';
    const timeout = setTimeout(() => resolve(null), 5000);
    image.onload = () => {
      clearTimeout(timeout);
      try { const canvas = document.createElement('canvas'); const ratio = Math.min(1, 480 / Math.max(image.width, image.height)); canvas.width = Math.max(1, Math.round(image.width * ratio)); canvas.height = Math.max(1, Math.round(image.height * ratio)); canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height); resolve(canvas.toDataURL('image/jpeg', .8)); } catch { resolve(null); }
    };
    image.onerror = () => { clearTimeout(timeout); resolve(null); }; image.src = url;
  });
}

export async function downloadEmployeePassport(data, companyName) {
  const sections = passportSections(data);
  const photoUrls = [...new Set([data.personal?.photoUrl || data.person.avatar, data.family?.photoUrl, ...sections.map(section => section.photo)].filter(Boolean))];
  const pictures = new Map(await Promise.all(photoUrls.map(async url => [url, await imageForPdf(url)])));
  const photo = (url, width = 90) => !url ? [] : pictures.get(url) ? [{ image: pictures.get(url), fit: [width, 110], margin: [0, 6, 0, 10] }] : [{ text: 'Photo unavailable in export; view it in the employee profile.', italics: true, fontSize: 9 }];
  const pdf = await loadPdfMake();
  pdf.createPdf({ pageSize: 'A4', pageMargins: [36, 32, 36, 32], defaultStyle: { fontSize: 10, color: '#243849' }, content: [
    { text: companyName || 'Company', fontSize: 18, bold: true }, { text: 'EMPLOYEE DIGITAL PASSPORT', fontSize: 12, margin: [0, 5, 0, 10] },
    { text: data.person.name, fontSize: 16, bold: true }, { text: `Staff category: ${data.person.staffCategory || (data.person.active ? 'working' : 'inactive')}`, margin: [0, 5, 0, 6] },
    ...photo(data.personal?.photoUrl || data.person.avatar),
    ...(data.family?.photoUrl ? [{ text: 'Family photograph', bold: true }, ...photo(data.family.photoUrl, 240)] : []),
    ...sections.flatMap(section => [{ text: section.title, bold: true, fontSize: 12, margin: [0, 14, 0, 6] }, ...photo(section.photo), ...(section.rows.length ? [{ table: { widths: [145, '*'], body: section.rows.map(([label, value]) => [{ text: String(label), bold: true }, String(value ?? '—')]) }, layout: 'lightHorizontalLines' }] : [{ text: 'None recorded' }])]),
  ] }).download(`Employee_Passport_${String(data.person.employeeId || data.person.id).replace(/[^a-z0-9_-]/gi, '_')}.pdf`);
}

export default function EmployeePassport({ data }) {
  const { tenant } = useAuth(); const [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  const download = async () => { setBusy(true); try { await downloadEmployeePassport(data, tenant?.name); } catch { showToast('Could not create passport PDF. Try again.', 'error'); } finally { setBusy(false); } };
  return <><button className="btn btn-outline btn-sm" onClick={() => setOpen(true)}>Digital passport</button>{open && createPortal(<div className="employee-passport-overlay" role="dialog" aria-modal="true" aria-label="Employee digital passport"><div className="employee-passport"><div className="employee-section-heading"><div><h2>Employee digital passport</h2><p>{data.person.name} · {data.person.employeeId || data.person.id}</p></div><div className="flex gap-2"><button className="btn btn-primary btn-sm" disabled={busy} onClick={download}>{busy ? 'Preparing…' : 'Download PDF'}</button><button className="btn btn-outline btn-sm" onClick={() => setOpen(false)}>Close passport</button></div></div>{data.personal?.photoUrl || data.person.avatar ? <ZoomPhoto className="emp-photo" src={data.personal?.photoUrl || data.person.avatar} alt={data.person.name} /> : null}{data.family?.photoUrl && <ZoomPhoto className="employee-family-photo" src={data.family.photoUrl} alt="Family photograph" />}{passportSections(data).map((section, i) => <section key={i} className="employee-entry"><h3>{section.title}</h3>{section.photo && <ZoomPhoto className="emp-photo" src={section.photo} alt={section.title} />}<dl className="emp-facts">{section.rows.map(([label, value], index) => <div key={index}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>)}</div></div>, document.body)}</>;
}
