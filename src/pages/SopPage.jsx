import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../i18n/LanguageContext';
import { describeError, sopApi } from '../services/api';
import Icon from '../components/common/Icon';

const languageOptions = [['en', 'English'], ['hinglish', 'Hinglish'], ['mr', 'मराठी']];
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
    const variant = doc.variants.find((item) => item.languageCode === language);
    return (
      <article key={doc.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="flex items-center" style={{ gap: 10 }}>
          <div style={{ flexShrink: 0, padding: 10, borderRadius: 'var(--radius)', background: 'var(--surface2)' }}><Icon name={doc.kind === 'restricted' ? 'LockKeyhole' : 'FileText'} size={23} /></div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11, color: 'var(--text3)' }}>{doc.id}</div>
            <h3 style={{ margin: '3px 0 0', fontSize: 15 }}>{doc.title}</h3>
          </div>
        </div>
        <div style={{ color: 'var(--text2)', fontSize: 13 }}>{doc.kind === 'common' ? 'Common employee document' : doc.kind === 'restricted' ? 'Founder only' : 'Designation SOP, KRA and KPI'} · {variant?.language} · {variant?.pages || 0} pages</div>
        {doc.canUpload && <div style={{ color: 'var(--text3)', fontSize: 12 }}>{doc.variants.filter((item) => item.available).length} of {doc.variants.length} languages uploaded</div>}
        <button className="btn btn-primary" style={{ alignSelf: 'flex-start', marginTop: 'auto' }} disabled={!variant?.available}
          onClick={() => setSelected({ id: doc.id, title: doc.title, ...variant })}>
          <Icon name="BookOpen" /> {variant?.available ? 'Open SOP' : 'Awaiting upload'}
        </button>
      </article>
    );
  }

  return (
    <div>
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
