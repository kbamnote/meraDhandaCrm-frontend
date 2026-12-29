import Icon from '../components/common/Icon';
/**
 * Designers View — read-only board.
 * A card for each designer on the staff list, with the number of jobs given to
 * them. It used to read a separate list that nothing kept up to date.
 */
import { useEffect, useMemo, useState } from 'react';
import { ref, onValue, db } from '../services/realtime';
import { useT } from '../i18n/LanguageContext';
import { jobsOfDesigner, workingDesigners } from '../utils/designers';

const S = {
  designers: { en: 'Designers', hi: 'डिज़ाइनर', hinglish: 'Designers', gu: 'ડિઝાઇનર', mr: 'डिझायनर', mwr: 'डिज़ाइनर' },
  designerOne: { en: 'designer', hi: 'डिज़ाइनर', hinglish: 'designer', gu: 'ડિઝાઇનર', mr: 'डिझायनर', mwr: 'डिज़ाइनर' },
  designerMany: { en: 'designers', hi: 'डिज़ाइनर', hinglish: 'designers', gu: 'ડિઝાઇનર', mr: 'डिझायनर', mwr: 'डिज़ाइनर' },
  jobs: { en: 'jobs', hi: 'जॉब', hinglish: 'jobs', gu: 'જોબ', mr: 'जॉब', mwr: 'जॉब' },
  noDesigners: { en: 'No designers yet.', hi: 'अभी तक कोई डिज़ाइनर नहीं।', hinglish: 'Abhi tak koi designer nahi.', gu: 'હજુ સુધી કોઈ ડિઝાઇનર નથી.', mr: 'अद्याप कोणतेही डिझायनर नाहीत.', mwr: 'अजे तांई कोई डिज़ाइनर कोनी।' },
  general: { en: 'General', hi: 'सामान्य', hinglish: 'General', gu: 'સામાન્ય', mr: 'सामान्य', mwr: 'सामान्य' },
  onLeave:  { en: 'On leave', hi: 'छुट्टी पर', hinglish: 'On leave', gu: 'રજા પર', mr: 'रजेवर', mwr: 'छुट्टी पर' },
  active:   { en: 'Active', hi: 'एक्टिव', hinglish: 'Active', gu: 'એક્ટિવ', mr: 'सक्रिय', mwr: 'एक्टिव' },
  assignedJobs: { en: 'assigned jobs', hi: 'असाइन की गई जॉब', hinglish: 'assigned jobs', gu: 'સોંપાયેલ જોબ', mr: 'नेमलेले जॉब', mwr: 'असाइन करी जॉब' },
};

export default function DesignersViewPage() {
  const t = useT(S);
  const [users, setUsers] = useState({});
  const [jobs, setJobs] = useState({});

  useEffect(() => {
    const u1 = onValue(ref(db, 'mpw/users'), (snap) => setUsers(snap.val() || {}));
    const u2 = onValue(ref(db, 'mpw/jobs'), (snap) => setJobs(snap.val() || {}));
    return () => { u1(); u2(); };
  }, []);

  const designerList = useMemo(() => workingDesigners(users), [users]);

  const jobList = useMemo(
    () => Object.entries(jobs).map(([id, j]) => ({ ...j, id })),
    [jobs]
  );

  return (
    <div data-legacy-id="page-designers-view">
      <div className="mb-4">
        <h2 className="crm-page-title"><Icon name="Palette" className="crm-icon-inline" /> {t('designers')}</h2>
        <div style={{ fontSize: 13, color: 'var(--text2)' }}>
          {designerList.length} {designerList.length === 1 ? t('designerOne') : t('designerMany')} · {jobList.length} {t('jobs')}
        </div>
      </div>

      {!designerList.length ? (
        <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--text3)' }}>
          {t('noDesigners')}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(220px,1fr))', gap: 12 }}>
          {designerList.map((d) => (
            <div key={d.id} className="card">
              <div className="flex items-center justify-between mb-2">
                <div style={{ fontSize: 15, fontWeight: 600 }}>{d.name || d.email || d.phone || '—'}</div>
                <span className={`badge ${d.onLeave ? 'badge-amber' : 'badge-green'}`}>{t(d.onLeave ? 'onLeave' : 'active')}</span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 8 }}>
                {d.department || t('general')}
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                <span style={{ fontSize: 28, fontWeight: 700 }}>{jobsOfDesigner(jobList, d).length}</span>
                <span style={{ fontSize: 12, color: 'var(--text3)' }}>{t('assignedJobs')}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
