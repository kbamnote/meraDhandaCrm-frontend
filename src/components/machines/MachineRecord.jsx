/** One entry in a machine's history: what happened, and who did it. */
import { useT } from '../../i18n/LanguageContext';
import { MACHINE_TEXT, fill, howLong } from './text';

const TONE = { breakdown: 'badge-red', repair: 'badge-amber', service: 'badge-blue', maintenance: 'badge-green', note: 'badge-gray' };

export default function MachineRecord({ r, showMachine }) {
  const t = useT(MACHINE_TEXT);
  const who = r.employee?.name || r.engineer?.name;
  const facts = [
    [t('problem'), r.complaint],
    [t('work'), r.workDone],
    [t('parts'), r.partsReplaced?.length ? r.partsReplaced.map((p) => `${p.name} × ${p.qty}`).join(', ') : null],
    [t('cost'), r.cost ? `₹${Number(r.cost).toLocaleString('en-IN')}` : null],
    [t('remarks'), r.remarks],
    [t('nextDue'), r.nextServiceDate],
  ].filter(([, v]) => v);
  return (
    <div className="machine-record" data-testid="machine-record">
      <div className="flex" style={{ justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div className="flex" style={{ gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <strong>{r.serviceDate || '—'}</strong>
          <span className={`badge ${TONE[r.kind] || 'badge-gray'}`}>{t(`k_${r.kind}`)}</span>
          {r.open ? <span className="badge badge-red">{t('stillOpen')}</span> : null}
        </div>
        {who ? (
          <span style={{ fontSize: 13, color: 'var(--text2)' }}>
            {r.kind === 'breakdown' ? t('reportedBy') : t('by')}: <b style={{ color: 'var(--text)' }}>{who}</b>
            {!r.employee ? ` (${t('engineer')}${r.engineer?.mobile ? `, ${r.engineer.mobile}` : ''})` : ''}
            {r.verification?.viaQr ? ` · ${t('scanned')}` : ''}
          </span>
        ) : null}
      </div>
      {showMachine && r.machineName ? <div style={{ fontWeight: 600, marginTop: 6 }}>{r.machineName}</div> : null}
      {r.title ? <div style={{ fontWeight: 600, marginTop: 6 }}>{r.title}</div> : null}
      {facts.length ? (
        <dl className="machine-facts">
          {facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
      ) : null}
      {r.fixedAt ? (
        <div style={{ fontSize: 13, color: 'var(--green)', marginTop: 8 }}>
          {fill(t('fixed'), { name: r.fixedByName || '—', time: howLong(r.stoppedMinutes || 0) })}
        </div>
      ) : null}
      {r.photos?.length ? (
        <div className="flex" style={{ gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
          {r.photos.map((p) => <a key={p} href={p} target="_blank" rel="noreferrer"><img src={p} alt="" className="machine-photo" data-testid="record-photo" /></a>)}
        </div>
      ) : null}
    </div>
  );
}
