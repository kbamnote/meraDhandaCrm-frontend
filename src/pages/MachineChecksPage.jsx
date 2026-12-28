/**
 * Machine Checks: the rounds that have come due, and the checklists they
 * are filled in against.
 *
 * This is its own queue rather than part of Daily Tasks. Sixteen machines
 * checked daily is roughly four hundred and eighty tasks a month on a board
 * that carries about three and a half thousand, and every KPI built on task
 * counts would move for reasons that have nothing to do with anyone's work.
 */
import { useCallback, useEffect, useState } from 'react';
import { ModuleTabs } from './ConsolidatedPages';
import { checklistApi, machineAdminApi } from '../services/api';
import { useT } from '../i18n/LanguageContext';
import { showToast } from '../components/common/toast';
import Icon from '../components/common/Icon';
import RoundForm from '../components/checklists/RoundForm';
import TemplateForm from '../components/checklists/TemplateForm';
import TicketsTab from '../components/checklists/TicketsTab';
import { CHECK_TEXT } from '../components/checklists/text';
import { CategoryFilter, MaintenanceTabs, inCategory, maintenanceOf, useCategoryName, useMaintenanceTab } from '../components/machines/Category';

function Dialog({ title, onClose, children }) {
  return (
    <div className="modal-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 900, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: 16, overflow: 'auto' }}>
      <div className="card" role="dialog" aria-label={title} style={{ width: '100%', maxWidth: 760, margin: 'auto' }}>
        <div className="flex" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h3 style={{ margin: 0 }}>{title}</h3>
          <button className="btn btn-ghost btn-sm" aria-label="Close" onClick={onClose}><Icon name="X" size={14} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function DueRounds({ kind }) {
  const t = useT(CHECK_TEXT);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [category, setCategory] = useState('');
  const categoryName = useCategoryName();
  const [open, setOpen] = useState(null); // { machineId, machineName, template }
  const load = useCallback(() => {
    setFailed(false);
    checklistApi.due().then(setData).catch(() => setFailed(true));
  }, []);
  useEffect(() => { load(); }, [load]);

  const start = async (row) => {
    try {
      const r = await checklistApi.forMachine(row.machineId);
      setOpen({ machineId: row.machineId, machineName: row.machineName, template: r.template });
    } catch (e) { showToast(e.response?.data?.error || t('failed'), 'error'); }
  };

  const filed = (r) => {
    setOpen(null);
    // A stopped machine is not a toast that slides away. It stays on screen
    // until somebody dismisses it, because the next thing that happens
    // should be the machine being left alone.
    if (r.stopUse) showToast(t('stopUse'), 'error');
    else showToast(r.outcome === 'issues' ? `${t('roundIssues')}: ${r.problems.length}` : t('roundClear'), r.outcome === 'issues' ? 'error' : 'success');
    load();
  };

  if (failed) return <div className="card">{t('failed')} <button className="btn btn-sm btn-outline" onClick={load}>{t('retry')}</button></div>;
  if (!data) return <div className="card">{t('loading')}</div>;
  const due = data.due.filter((row) => maintenanceOf(row.category) === kind);
  if (!due.length) return <div className="card" data-testid="none-due">{t(`noneDue_${kind}`)}</div>;

  return (
    <>
      <CategoryFilter rows={due} value={category} onChange={setCategory} />
      <div className="crm-box-grid" style={{ '--box-min': '270px' }}>
        {inCategory(due, category).map((row) => (
          <div key={row.machineId} className="card" data-testid="due-row">
            <div style={{ fontSize: 16, fontWeight: 700 }}>{row.machineName}</div>
            <div style={{ color: 'var(--text2)', fontSize: 13, marginBottom: 8 }}>
              {row.category ? `${categoryName(row.category)} · ` : ''}{row.templateName} · {row.itemCount} {t('items')}
            </div>
            <div style={{ fontSize: 13, marginBottom: 4 }}>
              {row.daysLate > 0
                ? <b style={{ color: 'var(--red)' }} data-testid="late">{row.daysLate} {t('late')}</b>
                : <span data-testid="due-today">{t('dueToday')}</span>}
            </div>
            <div style={{ color: 'var(--text3)', fontSize: 12, marginBottom: 10 }}>
              {t('lastDone')}: {row.lastDone || t('never')}
            </div>
            <button className="btn btn-primary btn-sm" data-testid={`start-${row.machineId}`} onClick={() => start(row)}>
              <Icon name="ClipboardCheck" /> {t('startRound')}
            </button>
          </div>
        ))}
      </div>
      {open ? (
        <Dialog title={`${open.machineName} · ${open.template.name}`} onClose={() => setOpen(null)}>
          <RoundForm machineId={open.machineId} template={open.template}
            onCancel={() => setOpen(null)} onFiled={filed} />
        </Dialog>
      ) : null}
    </>
  );
}

function Checklists({ kind }) {
  const t = useT(CHECK_TEXT);
  const [data, setData] = useState(null);
  const [machines, setMachines] = useState([]);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(null); // template | 'new'
  const categoryName = useCategoryName();
  const load = useCallback(() => {
    setFailed(false);
    checklistApi.templates().then(setData).catch(() => setFailed(true));
    machineAdminApi.list().then((r) => setMachines(r.machines || [])).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);

  const saved = (r) => {
    setEditing(null);
    showToast(t('saved'), 'success');
    load();
    if (r?.itemsChanged) showToast(`${t('version')} ${r.version}`, 'success');
  };

  if (failed) return <div className="card">{t('failed')} <button className="btn btn-sm btn-outline" onClick={load}>{t('retry')}</button></div>;
  if (!data) return <div className="card">{t('loading')}</div>;

  const kindOf = (tpl) => maintenanceOf(tpl.appliesTo === 'machine' ? machines.find((m) => m.id === tpl.machineId)?.category : tpl.category);
  const templates = data.templates.filter((tpl) => kindOf(tpl) === kind);
  return (
    <>
      {data.canManage ? (
        <div style={{ marginBottom: 12 }}>
          <button className="btn btn-primary" data-testid="new-template" onClick={() => setEditing('new')}>
            <Icon name="Plus" /> {t('newChecklist')}
          </button>
        </div>
      ) : null}
      {templates.length ? (
        <div className="crm-box-grid" style={{ '--box-min': '270px' }}>
          {templates.map((tpl) => (
            <div key={tpl.id} className="card" data-testid="template-row">
              <div className="flex" style={{ justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                <div style={{ fontSize: 16, fontWeight: 700 }}>{tpl.name}</div>
                <span style={{ fontSize: 11, color: 'var(--text3)' }}>{t('version')} {tpl.version}</span>
              </div>
              <div style={{ color: 'var(--text2)', fontSize: 13, margin: '4px 0 8px' }}>
                {tpl.appliesTo === 'machine'
                  ? (machines.find((m) => m.id === tpl.machineId)?.name || t('appliesMachine'))
                  : categoryName(tpl.category)}
                {' · '}{t(`freq${tpl.frequency[0].toUpperCase()}${tpl.frequency.slice(1)}`)}
              </div>
              <div style={{ fontSize: 13 }}>
                {tpl.itemCount} {t('items')}
                {tpl.criticalCount ? (
                  <span style={{ color: 'var(--red)', marginLeft: 8, fontWeight: 600 }} data-testid="critical-count">
                    <Icon name="TriangleAlert" size={12} /> {tpl.criticalCount}
                  </span>
                ) : null}
              </div>
              {data.canManage ? (
                <button className="btn btn-outline btn-sm" style={{ marginTop: 10 }}
                  data-testid={`edit-${tpl.id}`} onClick={() => setEditing(tpl)}>
                  <Icon name="Pencil" /> {t('editChecklist')}
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : <div className="card" data-testid="no-templates">{t('noTemplates')}</div>}

      {editing ? (
        <Dialog title={editing === 'new' ? t('newChecklist') : editing.name} onClose={() => setEditing(null)}>
          <TemplateForm template={editing === 'new' ? null : editing} machines={machines} category={kind} categories={data.categories}
            onCancel={() => setEditing(null)} onSaved={saved} />
        </Dialog>
      ) : null}
    </>
  );
}

export default function MachineChecksPage() {
  const t = useT(CHECK_TEXT);
  const [kind, setKind] = useMaintenanceTab();
  return (
    <div className="crm-stack">
      <div className="ui-head">
        <h1 className="crm-page-title">{t('title')}</h1>
        <p style={{ color: 'var(--text2)', marginTop: 4 }}>{t('intro')}</p>
      </div>
      <MaintenanceTabs value={kind} onChange={setKind} />
      <ModuleTabs options={[
        { key: 'due', label: t('tabDue') },
        { key: 'breakdowns', label: t('tabTickets') },
        { key: 'lists', label: t('tabTemplates') },
      ]}>
        {(tab) => {
          if (tab === 'lists') return <Checklists key={kind} kind={kind} />;
          // The dialog is passed down rather than imported, so every modal
          // on this page opens and scrolls the same way.
          if (tab === 'breakdowns') return <TicketsTab key={kind} kind={kind} Dialog={Dialog} />;
          return <DueRounds key={kind} kind={kind} />;
        }}
      </ModuleTabs>
    </div>
  );
}
