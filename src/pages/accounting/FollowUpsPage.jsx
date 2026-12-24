/**
 * Follow-ups and Auto Reminders, one module with two tabs.
 *
 * The tab lives in the address (?tab=auto) so a refresh, a bookmark and the
 * old Auto Reminders link all land where they should. Only the open tab is
 * mounted: each one loads its own list and neither should run unseen.
 */
import { useSearchParams } from 'react-router-dom';
import PaymentRemindersPage from './PaymentRemindersPage';
import ReminderCampaignPage from './ReminderCampaignPage';
import { useT } from '../../i18n/LanguageContext';

const S = {
  followUps: { en: 'Follow-ups', hi: 'फॉलो-अप', hinglish: 'Follow-ups', gu: 'ફોલો-અપ', mr: 'फॉलो-अप', mwr: 'फॉलो-अप' },
  auto: { en: 'Auto Reminders', hi: 'ऑटो रिमाइंडर', hinglish: 'Auto Reminders', gu: 'ઓટો રિમાઇન્ડર', mr: 'ऑटो रिमाइंडर', mwr: 'ऑटो रिमाइंडर' },
};

export default function FollowUpsPage() {
  const t = useT(S);
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'auto' ? 'auto' : 'followUps';
  const open = (key) => setParams(key === 'auto' ? { tab: 'auto' } : {}, { replace: true });

  return (
    <div>
      <div role="tablist" className="flex" style={{ gap: 8, padding: '16px 16px 0', flexWrap: 'wrap' }}>
        {['followUps', 'auto'].map((key) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key}
            className={`btn btn-sm ${tab === key ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => open(key)}>
            {t(key)}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === 'auto' ? <ReminderCampaignPage /> : <PaymentRemindersPage />}
      </div>
    </div>
  );
}
