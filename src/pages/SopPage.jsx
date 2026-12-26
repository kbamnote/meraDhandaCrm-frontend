import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../i18n/LanguageContext';
import { describeError, sopApi } from '../services/api';
import DailySopChecklist from '../components/tasks/DailySopChecklist';
import Icon from '../components/common/Icon';

const languageOptions = [['en', 'English'], ['hinglish', 'Hinglish'], ['mr', 'मराठी']];
// The Rule Book may exist in one language only; better to open that than nothing.
const variantFor = (doc, language) => {
  const exact = doc.variants.find((item) => item.languageCode === language);
  return doc.ownFile && !exact?.available ? doc.variants.find((item) => item.available) || exact : exact;
};
const documentLanguage = (lang) => lang === 'mr' ? 'mr' : ['hi', 'hinglish'].includes(lang) ? 'hinglish' : 'en';

export default function SopPage() {
  const { profile } = useAuth();
  const { lang } = useLang();
  const [language, setLanguage] = useState(documentLanguage(lang));
  const [library, setLibrary] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState('');
  const [importProgress, setImportProgress] = useState(null);
  const [importResult, setImportResult] = useState('');
  const [downloading, setDownloading] = useState(null);
  const [uploading, setUploading] = useState(null);
  const folderInput = useRef(null);
  const importRun = useRef(0);

  useEffect(() => {
    setLanguage(documentLanguage(lang));
    setSelected(null);
  }, [lang]);

  useEffect(() => {
    let active = true;
    setLibrary(null);
    setError('');
    setSelected(null);
    setImportProgress(null);
    sopApi.list().then((result) => { if (active) setLibrary(result); })
      .catch((err) => { if (active) setError(describeError(err, 'Could not load your SOP documents.')); });
    return () => { active = false; importRun.current += 1; };
  }, [profile?.id, profile?.tenantId, profile?.role, profile?.customRole, profile?.department, revision]);

  useEffect(() => {
    let active = true;
    let objectUrl = null;
    setPreview(null);
    setPreviewError('');
    if (!selected) return undefined;
    sopApi.pdf(selected.id, selected.languageCode)
      .then((file) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(file);
        setPreview(objectUrl);
      })
      .catch((err) => { if (active) setPreviewError(describeError(err, 'Could not open this PDF.')); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [selected]);

  const documents = library?.documents || [];
  const canImport = documents.some((doc) => doc.canUpload);
  const filtered = documents.filter((doc) => [doc.title, doc.id].some((value) => value.toLowerCase().includes(search.toLowerCase().trim())));
  const availableCount = documents.filter((doc) => variantFor(doc, language)?.available).length;

  async function downloadDocument(doc, variant) {
    if (downloading) return;
    setDownloading(doc.id);
    setError('');
    try {
      const file = await sopApi.pdf(doc.id, variant.languageCode);
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = variant.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      setError(describeError(err, 'Could not download this PDF.'));
    } finally {
      setDownloading(null);
    }
  }

  async function uploadOwnFile(doc, event) {
    const [file] = event.target.files || [];
    event.target.value = '';
    if (!file || uploading) return;
    setUploading(doc.id);
    setError('');
    try {
      await sopApi.upload(doc.id, language, file);
      setImportResult(`${doc.title} uploaded.`);
      setRevision((value) => value + 1);
    } catch (err) {
      setImportResult(describeError(err, 'Could not upload this PDF.'));
    } finally {
      setUploading(null);
    }
  }

  async function importFolder(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    const uploadable = new Map();
    for (const doc of documents.filter((item) => item.canUpload)) {
      for (const variant of doc.variants) uploadable.set(variant.fileName, { id: doc.id, ...variant });
    }
    const matches = new Map(files.filter((file) => uploadable.has(file.name)).map((file) => [file.name, file]));
    if (!matches.size) { setImportResult('No approved PDFs matched the selected folder. Choose the supplied SOP folder.'); return; }
    const run = ++importRun.current;
    let completed = 0;
    let uploaded = 0;
    const failed = [];
    setImportResult('');
    setImportProgress({ completed, total: matches.size });
    for (const [name, file] of matches) {
      if (run !== importRun.current) return;
      const target = uploadable.get(name);
      try { await sopApi.upload(target.id, target.languageCode, file); uploaded += 1; }
      catch (err) { failed.push(`${name} (${describeError(err, 'upload failed')})`); }
      if (run !== importRun.current) return;
      setImportProgress({ completed: ++completed, total: matches.size });
    }
    setImportProgress(null);
    setImportResult(`${uploaded} of ${matches.size} matched PDFs uploaded.${failed.length ? ` Failed: ${failed.join('; ')}` : ''}`);
    setRevision((value) => value + 1);
  }

  function documentCard(doc) {
    const variant = variantFor(doc, language);
    const languageName = languageOptions.find(([code]) => code === language)?.[1];
    return (
      <article key={doc.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="flex items-center" style={{ gap: 10 }}>
          <div style={{ flexShrink: 0, padding: 10, borderRadius: 'var(--radius)', background: 'var(--surface2)' }}><Icon name={doc.kind === 'restricted' ? 'LockKeyhole' : 'FileText'} size={23} /></div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11, color: 'var(--text3)' }}>{doc.id}</div>
            <h3 style={{ margin: '3px 0 0', fontSize: 15 }}>{doc.title}</h3>
          </div>
        </div>
        <div className="flex items-center justify-between" style={{ color: 'var(--text2)', fontSize: 13, flexWrap: 'wrap', gap: 8 }}>
          <span>{doc.kind === 'common' ? 'Common employee document' : doc.kind === 'restricted' ? 'Founder only' : 'Designation SOP, KRA and KPI'} · {variant?.language}{variant?.pages ? ` · ${variant.pages} pages` : ''}</span>
          <span className={`badge ${variant?.available ? 'badge-green' : 'badge-amber'}`}>{variant?.available ? 'Available' : 'Pending upload'}</span>
        </div>
        {doc.canUpload && <div style={{ color: 'var(--text3)', fontSize: 12 }}>{doc.variants.filter((item) => item.available).length} of {doc.variants.length} languages uploaded</div>}
        <div className="flex gap-2" style={{ flexWrap: 'wrap', marginTop: 'auto' }}>
          <button className="btn btn-primary" disabled={!variant?.available} onClick={() => setSelected({ id: doc.id, title: doc.title, ...variant })}>
            <Icon name="BookOpen" /> {!variant?.available ? 'Awaiting upload' : doc.ownFile ? 'Open' : 'Open SOP'}
          </button>
          {variant?.available && <button className="btn btn-ghost" disabled={!!downloading} onClick={() => downloadDocument(doc, variant)}>
            <Icon name="Download" /> {downloading === doc.id ? 'Downloading…' : 'Download'}
          </button>}
          {doc.ownFile && doc.canUpload && <label className="btn btn-outline" style={{ cursor: 'pointer' }}>
            <Icon name="Upload" /> {uploading === doc.id ? 'Uploading…' : `Upload ${languageName} PDF`}
            <input type="file" accept="application/pdf,.pdf" aria-label={`${doc.title} PDF`} disabled={!!uploading} style={{ display: 'none' }} onChange={(event) => uploadOwnFile(doc, event)} />
          </label>}
        </div>
      </article>
    );
  }

  return (
    <div>
      <DailySopChecklist />
      <div className="flex items-center justify-between" style={{ flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
        <div><h2 className="crm-page-title"><Icon name="BookOpen" size={23} /> SOP / KRA / KPI</h2>
          <div style={{ color: 'var(--text2)', marginTop: 5 }}>{[library?.designation, library?.department].filter(Boolean).join(' · ') || 'Employee document library'}</div></div>
        {canImport && <>
          <input ref={folderInput} type="file" multiple webkitdirectory="" aria-label="SOP folder" style={{ display: 'none' }} onChange={importFolder} />
          <button className="btn btn-primary" disabled={!!importProgress} onClick={() => folderInput.current?.click()}><Icon name="Upload" /> Import SOP folder</button>
        </>}
      </div>
      {importProgress && <div className="card" role="status" style={{ marginBottom: 14 }}>Uploading {importProgress.completed} / {importProgress.total} PDFs… <progress max={importProgress.total} value={importProgress.completed} style={{ width: '100%' }} /></div>}
      {importResult && <div className="card" role="status" style={{ marginBottom: 14, overflowWrap: 'anywhere' }}>{importResult}</div>}
      {error && <div className="card" role="alert" style={{ color: 'var(--red)' }}>{error} <button className="btn btn-ghost" onClick={() => setRevision((value) => value + 1)}>Retry</button></div>}
      {!library && !error && <div className="card">Loading your SOPs…</div>}
      {library && <>
        {documents.length > 0 && <div className="card" style={{ marginBottom: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <b>{availableCount} of {documents.length} documents available in {languageOptions.find(([code]) => code === language)?.[1]}</b>
            {availableCount < documents.length && <div style={{ color: 'var(--text2)', fontSize: 13, marginTop: 4 }}>
              {canImport ? 'Import the approved SOP folder to make missing documents available.' : 'Your company administrator needs to upload the remaining PDFs.'}
            </div>}
          </div>
          <progress aria-label="Documents available" value={availableCount} max={documents.length} style={{ width: 'min(100%, 220px)', height: 8, accentColor: 'var(--green)' }} />
        </div>}
        <div className="flex items-center" style={{ flexWrap: 'wrap', gap: 12, marginBottom: 18 }}>
          <select className="input" aria-label="SOP language" value={language} style={{ width: 'auto' }} onChange={(event) => { setLanguage(event.target.value); setSelected(null); }}>
            {languageOptions.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select>
          <input className="input" aria-label="Search SOP documents" placeholder="Search documents…" style={{ maxWidth: 300 }} value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        {['common', 'role', 'restricted'].map((kind) => {
          const group = filtered.filter((doc) => doc.kind === kind);
          return group.length > 0 && <section key={kind} style={{ marginBottom: 22 }}>
            <h3 style={{ fontSize: 15, marginBottom: 10 }}>{kind === 'common' ? 'Common employee documents' : kind === 'restricted' ? 'Founder documents' : 'Designation-specific documents'}</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: 12 }}>{group.map(documentCard)}</div>
          </section>;
        })}
        {!filtered.length && <div className="card">No matching documents.</div>}
        {!canImport && !documents.some((doc) => doc.kind !== 'common') && <div className="card" style={{ color: 'var(--text2)' }}>Your designation-specific SOP is not assigned yet. Ask HR to verify your designation in Permissions &amp; Team.</div>}
      </>}
      {selected && <div role="dialog" aria-modal="true" aria-label={selected.title} style={{ position: 'fixed', inset: 0, background: '#0009', zIndex: 1000, padding: 12, display: 'flex', justifyContent: 'center', alignItems: 'center' }} onClick={(event) => { if (event.target === event.currentTarget) setSelected(null); }}>
        <div className="card" style={{ width: 'min(1050px, 100%)', height: '90vh', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="flex items-center justify-between" style={{ gap: 10, flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0 }}>{selected.title} · {selected.language}</h3>
            <div className="flex items-center gap-2">
              {preview && <a className="btn btn-primary btn-sm" href={preview} download={selected.fileName}><Icon name="Download" /> Download PDF</a>}
              <button className="btn btn-ghost" aria-label="Close SOP" onClick={() => setSelected(null)}><Icon name="X" size={20} /></button>
            </div>
          </div>
          {previewError ? <p role="alert">{previewError}</p> : preview ? <iframe title={`${selected.title} PDF`} src={preview} style={{ width: '100%', flex: 1, minHeight: 0, border: '1px solid var(--border)', borderRadius: 'var(--radius)' }} /> : <p>Opening document…</p>}
        </div>
      </div>}
    </div>
  );
}
