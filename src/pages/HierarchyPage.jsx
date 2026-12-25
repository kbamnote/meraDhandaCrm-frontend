/**
 * HierarchyPage — Interactive org-chart tree.
 *
 * - Builds a proper parent→children tree from the `reportsTo` field on each user.
 * - Users with no `reportsTo` (or a broken reference) sit at the root level.
 * - Admins can DRAG any node and DROP it onto another node to reassign that
 *   person's manager (calls authApi.updateUser with the new reportsTo).
 * - Dropping onto the root "strip" clears the manager.
 * - Uses native HTML5 drag-and-drop — zero extra dependencies.
 */
import { IconLabel } from '../components/common/Icon';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ref, onValue, db } from '../services/realtime';
import { useT } from '../i18n/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { authApi } from '../services/api';
import { showToast } from '../components/common/toast';

/* ─── translations ─────────────────────────────────────────────────────────── */
const S = {
  orgHierarchy:  { en: '🏢 Org Hierarchy',   hi: '🏢 संगठन पदानुक्रम', hinglish: '🏢 Org Hierarchy', gu: '🏢 સંસ્થા પદાનુક્રમ', mr: '🏢 संस्था उतरंड',        mwr: '🏢 संगठन पदानुक्रम' },
  person:        { en: 'person',              hi: 'व्यक्ति',           hinglish: 'person',          gu: 'વ્યક્તિ',              mr: 'व्यक्ती',              mwr: 'व्यक्ति' },
  people:        { en: 'people',              hi: 'लोग',              hinglish: 'people',          gu: 'લોકો',                mr: 'लोक',                  mwr: 'लोग' },
  noUsers:       { en: 'No users yet.',       hi: 'अभी कोई यूज़र नहीं।', hinglish: 'No users yet.',  gu: 'હજુ કોઈ યૂઝર નથી.', mr: 'अद्याप युझर नाहीत.',    mwr: 'अजे कोई यूज़र कोनी।' },
  reportsTo:     { en: 'Reports to',          hi: 'रिपोर्ट करता है',  hinglish: 'Reports to',      gu: 'રિપોર્ટ કરે',         mr: 'रिपोर्ट करतो',         mwr: 'रिपोर्ट करै' },
  noManager:     { en: '— No manager —',      hi: '— कोई मैनेजर नहीं —', hinglish: '— No manager —', gu: '— મેનેજર નહીં —',    mr: '— मॅनेजर नाही —',      mwr: '— कोई मैनेजर कोनी —' },
  managerSaved:  { en: 'Manager updated',     hi: 'मैनेजर अपडेट हो गया', hinglish: 'Manager updated', gu: 'મેનેજર અપડેટ થયો',  mr: 'मॅनेजर अपडेट झाला',    mwr: 'मैनेजर अपडेट हो ग्यो' },
  failed:        { en: 'Failed',              hi: 'नहीं हुआ',         hinglish: 'Failed',          gu: 'નિષ્ફળ',              mr: 'अयशस्वी',              mwr: 'कोनी हुयो' },
  dragHint:      { en: 'Drag a card onto another to reassign reporting line', hi: 'रिपोर्टिंग बदलने के लिए कार्ड को दूसरे पर खींचें', hinglish: 'Reporting change karne ke liye card drag karein', gu: 'રિપોર્ટિંગ બદલવા કાર્ડ ખેંચો', mr: 'रिपोर्टिंग बदलण्यासाठी कार्ड ड्रॅग करा', mwr: 'रिपोर्टिंग बदलण खातर कार्ड खींचो' },
  rootDrop:      { en: 'Drop here to remove manager', hi: 'यहाँ छोड़ें — मैनेजर हटाएं', hinglish: 'Yahan drop karein — manager hatayein', gu: 'અહીં છોડો — મેનેજર હટાવો', mr: 'येथे सोडा — मॅनेजर काढा', mwr: 'इठे छोड़ो — मैनेजर हटावो' },
  pending:       { en: 'pending', hi: 'पेंडिंग', hinglish: 'pending', gu: 'પેન્ડિંગ', mr: 'प्रलंबित', mwr: 'पेंडिंग' },
};

/* ─── role → badge colour ─────────────────────────────────────────────────── */
const ROLE_COLOR = {
  owner: '#dc2626', superadmin: '#dc2626', admin: '#dc2626',
  manager: '#d97706', floor_manager: '#d97706', hr: '#d97706',
  designer: '#2563eb', jobsetter: '#2563eb', sales: '#2563eb',
  accountant: '#7c3aed', cashier: '#7c3aed', inventory: '#7c3aed',
  staff: '#059669', viewer: '#059669', pending: '#9ca3af',
};
const roleColor = (r) => ROLE_COLOR[r] || '#6b7280';

/*
 * Who sits above whom when two people share a level.
 *
 * `director` is listed although it is not one of the stored roles: it
 * is written as a customRole, and it is the title this chart is read
 * for. Anything unlisted lands mid-table rather than at either end, so
 * a new role never silently jumps to the top.
 */
const ROLE_RANK = {
  director: 0, owner: 1, superadmin: 1, admin: 2,
  manager: 3, floor_manager: 3, hr: 3,
  accountant: 4, cashier: 4, inventory: 4,
  designer: 5, jobsetter: 5, sales: 5,
  staff: 6, viewer: 7, pending: 8,
};
const roleRank = (node) => {
  if (!node) return 6;
  const custom = String(node.customRole || '').toLowerCase();
  if (ROLE_RANK[custom] !== undefined) return ROLE_RANK[custom];
  const role = String(node.role || '').toLowerCase();
  return ROLE_RANK[role] !== undefined ? ROLE_RANK[role] : 6;
};

/* ─── avatar initials ─────────────────────────────────────────────────────── */
function initials(name, email) {
  const src = name || email || '?';
  return src.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

/* ─── build tree from flat user list ─────────────────────────────────────── */
function buildTree(usersObj) {
  const byId = {};
  Object.entries(usersObj).forEach(([id, u]) => {
    byId[id] = { ...u, id, children: [] };
  });
  const roots = [];
  Object.values(byId).forEach((node) => {
    const parentId = node.reportsTo;
    if (parentId && byId[parentId]) {
      byId[parentId].children.push(node);
    } else {
      roots.push(node);
    }
  });
  /*
   * Seniority first, then name.
   *
   * Sorting every level alphabetically put whoever was called "Abid"
   * above the Director — on an ORG CHART, where the order down the page
   * is the only thing saying who reports to whom among people at the
   * same level. Name remains the tie-break inside a rank, so a row of
   * designers still reads alphabetically.
   */
  const sort = (nodes) => {
    nodes.sort((a, b) => {
      const r = roleRank(a) - roleRank(b);
      if (r !== 0) return r;
      return (a.name || a.email || '').localeCompare(b.name || b.email || '');
    });
    nodes.forEach((n) => sort(n.children));
  };
  sort(roots);
  return roots;
}

/* ─── single tree node card ───────────────────────────────────────────────── */
function TreeNode({ node, depth, canEdit, onDrop, dragId, setDragId, saving, managerOptions, onSetManager }) {
  const [collapsed, setCollapsed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [over, setOver] = useState(false);
  const isDragging = dragId === node.id;
  const isTarget  = over && dragId && dragId !== node.id;

  const handleDragStart = (e) => {
    if (!canEdit) return;
    e.stopPropagation();
    setDragId(node.id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', node.id);
  };
  const handleDragOver = (e) => {
    if (!canEdit || !dragId || dragId === node.id) return;
    e.preventDefault(); // Required to allow drop
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    setOver(true);
  };
  const handleDragLeave = (e) => {
    e.stopPropagation();
    setOver(false);
  };
  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setOver(false);
    if (!dragId || dragId === node.id) return;
    onDrop(dragId, node.id);
  };

  const cardStyle = {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    background: isTarget ? 'var(--primary-light, #eff6ff)' : 'var(--surface)',
    border: isTarget ? '2px dashed var(--primary)' : `1px solid ${isDragging || editing ? 'var(--primary)' : 'var(--border)'}`,
    borderRadius: 6,
    padding: '6px 8px',
    minWidth: 110,
    maxWidth: 130,
    cursor: canEdit ? 'pointer' : 'default',
    opacity: isDragging ? 0.45 : 1,
    transition: 'all .15s',
    boxShadow: isTarget || editing ? '0 0 0 3px rgba(59,130,246,.18)' : '0 1px 2px rgba(0,0,0,.04)',
    userSelect: 'none',
    textAlign: 'center',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      {/* ── card ── */}
      <div
        draggable={canEdit && !editing}
        onDragStart={handleDragStart}
        onDragEnd={() => setDragId(null)}
        onDragOver={handleDragOver}
        onDragEnter={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => canEdit && setEditing(!editing)}
        style={cardStyle}
        title="Drag or click to reassign manager"
      >
        <div style={{
          width: 26, height: 26, borderRadius: '50%',
          background: `${roleColor(node.role)}22`,
          border: `1px solid ${roleColor(node.role)}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 10, fontWeight: 700, color: roleColor(node.role),
          marginBottom: 4,
        }}>
          {initials(node.name, node.email)}
        </div>
        
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', width: '100%' }}>
          {node.name || node.email?.split('@')[0] || node.id}
        </div>
        
        <span style={{
          fontSize: 9, fontWeight: 700, letterSpacing: .2, textTransform: 'uppercase',
          color: roleColor(node.role), marginTop: 2,
          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', width: '100%',
        }}>
          {node.customRole || node.role || 'pending'}
        </span>

        {/* Editor Dropdown for click fallback */}
        {editing && canEdit && (
          <div
            onClick={(e) => e.stopPropagation()} // Prevent closing when interacting with select
            style={{
              position: 'absolute', top: '100%', left: '50%', transform: 'translateX(-50%)',
              zIndex: 10, background: 'var(--surface)', padding: '12px', borderRadius: 8,
              border: '1px solid var(--border)', marginTop: 8, boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
              width: 200, cursor: 'default'
            }}
          >
            <label style={{ fontSize: 11, fontWeight: 600, color: 'var(--text2)', marginBottom: 4, display: 'block', textAlign: 'left' }}>
              ↳ Manager
            </label>
            <select
              className="input"
              style={{ width: '100%', padding: '4px 8px', fontSize: 13 }}
              value={node.reportsTo || ''}
              onChange={(e) => {
                 onSetManager(node.id, e.target.value);
                 setEditing(false);
              }}
            >
              <option value="">— No manager —</option>
              {managerOptions.filter((o) => {
                const isDescendant = (childId, ancestorId) => {
                   if(childId === ancestorId) return true;
                   const childNode = managerOptions.find(n => n.id === childId);
                   if(!childNode || !childNode.reportsTo) return false;
                   return isDescendant(childNode.reportsTo, ancestorId);
                }
                return o.id !== node.id && !isDescendant(o.id, node.id);
              }).map(o => (
                <option key={o.id} value={o.id}>{o.name}</option>
              ))}
            </select>
            <button
              onClick={() => setEditing(false)}
              className="btn btn-secondary"
              style={{ width: '100%', marginTop: 8, padding: '4px 0', fontSize: 12 }}
            >
              Cancel
            </button>
          </div>
        )}

        {/* collapse toggle */}
        {node.children.length > 0 && !editing && (
          <button
            onClick={(e) => { e.stopPropagation(); setCollapsed((v) => !v); }}
            style={{
              position: 'absolute', bottom: -10, left: '50%', transform: 'translateX(-50%)',
              width: 20, height: 20, borderRadius: '50%', border: '1px solid var(--border)',
              background: 'var(--surface)', cursor: 'pointer', fontSize: 12, lineHeight: '12px',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'var(--text2)', zIndex: 2, padding: 0,
            }}
          >
            {collapsed ? '+' : '−'}
          </button>
        )}
      </div>

      {/* ── children branch ── */}
      {!collapsed && node.children.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          {/* vertical connector down */}
          <div style={{ width: 1, height: 16, background: 'var(--border)' }} />
          {/* horizontal bar */}
          {node.children.length > 1 && (
            <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', width: '100%' }}>
              <div style={{
                position: 'absolute', top: 0,
                // Draw line between the center of the first child and center of the last child
                left: `calc(50% / ${node.children.length})`,
                right: `calc(50% / ${node.children.length})`,
                height: 1, background: 'var(--border)',
              }} />
            </div>
          )}
          {/* children row */}
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            {node.children.map((child) => (
              <div key={child.id} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1 }}>
                {/* vertical connector to each child */}
                <div style={{ width: 1, height: 12, background: 'var(--border)' }} />
                <TreeNode
                  node={child}
                  depth={depth + 1}
                  canEdit={canEdit}
                  onDrop={onDrop}
                  dragId={dragId}
                  setDragId={setDragId}
                  saving={saving}
                  managerOptions={managerOptions}
                  onSetManager={onSetManager}
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── main page ───────────────────────────────────────────────────────────── */
export default function HierarchyPage() {
  const t = useT(S);
  const { hasRole } = useAuth();
  const canEdit = hasRole('admin', 'superadmin', 'owner');

  const [usersObj, setUsersObj] = useState({});
  const [dragId, setDragId]     = useState(null);
  const [saving, setSaving]     = useState(false);
  const [rootOver, setRootOver] = useState(false);

  useEffect(() => {
    const u = onValue(ref(db, 'mpw/users'), (snap) => setUsersObj(Object.fromEntries(Object.entries(snap.val() || {}).filter(([, user]) => user.active !== false))));
    return () => u();
  }, []);

  const roots = useMemo(() => buildTree(usersObj), [usersObj]);
  const totalUsers = Object.keys(usersObj).length;

  // Dropdown options for click-to-edit
  const managerOptions = useMemo(
    () => Object.entries(usersObj)
      .map(([id, u]) => ({ id, name: u.name || u.email || id, reportsTo: u.reportsTo }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    [usersObj]
  );

  const onDrop = useCallback(async (movedId, newParentId) => {
    // Guard against circular ref — don't allow dropping onto own descendant.
    const isDescendant = (nodeId, ancestorId, obj) => {
      if (!nodeId || !obj[nodeId]) return false;
      if (nodeId === ancestorId) return true;
      return isDescendant(obj[nodeId]?.reportsTo, ancestorId, obj);
    };
    if (isDescendant(newParentId, movedId, usersObj)) {
      showToast('Cannot move a manager under their own report — circular hierarchy!', 'error');
      return;
    }
    setSaving(true);
    try {
      await authApi.updateUser(movedId, { reportsTo: newParentId || null });
      showToast(t('managerSaved'), 'success');
    } catch (err) {
      showToast(err.response?.data?.error || t('failed'), 'error');
    } finally { setSaving(false); }
  }, [usersObj, t]);

  // Drop onto root zone → clear manager
  const handleRootDrop = (e) => {
    e.preventDefault();
    setRootOver(false);
    if (!dragId) return;
    onDrop(dragId, null);
  };

  return (
    <div data-legacy-id="page-hierarchy" style={{ minHeight: '60vh' }}>
      {/* header */}
      <div style={{ marginBottom: 20 }}>
        <h2 className="crm-page-title" style={{ marginBottom: 4 }}><IconLabel label={t('orgHierarchy')} /></h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, color: 'var(--text2)' }}>
            {totalUsers} {totalUsers === 1 ? t('person') : t('people')}
          </span>
          {saving && (
            <span style={{ fontSize: 12, color: 'var(--primary)', fontWeight: 600 }}>
              ⏳ Saving…
            </span>
          )}
          {canEdit && (
            <span style={{ fontSize: 12, color: 'var(--text3)', fontStyle: 'italic' }}>
              💡 {t('dragHint')}
            </span>
          )}
        </div>
      </div>

      {!totalUsers ? (
        <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--text3)' }}>
          {t('noUsers')}
        </div>
      ) : (
        <>
          {/* ── root drop zone (clear manager) ── */}
          {canEdit && dragId && (
            <div
              onDragOver={(e) => { e.preventDefault(); setRootOver(true); }}
              onDragLeave={() => setRootOver(false)}
              onDrop={handleRootDrop}
              style={{
                border: `2px dashed ${rootOver ? 'var(--primary)' : 'var(--border)'}`,
                background: rootOver ? 'var(--primary-light, #eff6ff)' : 'transparent',
                borderRadius: 10, padding: '10px 20px', marginBottom: 20,
                textAlign: 'center', fontSize: 13, color: rootOver ? 'var(--primary)' : 'var(--text3)',
                transition: 'all .15s',
              }}
            >
              🗂 {t('rootDrop')}
            </div>
          )}

          {/* ── scrollable tree canvas ── */}
          <div style={{ overflowX: 'auto', overflowY: 'visible', paddingBottom: 40 }}>
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 0,
              minWidth: 'max-content',
              paddingTop: 12,
            }}>
              {roots.length === 1 ? (
                /* single root — render inline */
                <TreeNode
                  node={roots[0]}
                  depth={0}
                  canEdit={canEdit}
                  onDrop={onDrop}
                  dragId={dragId}
                  setDragId={setDragId}
                  saving={saving}
                  managerOptions={managerOptions}
                  onSetManager={onDrop}
                />
              ) : (
                /* multiple roots — lay them horizontally */
                <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'nowrap', justifyContent: 'center' }}>
                  {roots.map((root) => (
                    <TreeNode
                      key={root.id}
                      node={root}
                      depth={0}
                      canEdit={canEdit}
                      onDrop={onDrop}
                      dragId={dragId}
                      setDragId={setDragId}
                      saving={saving}
                      managerOptions={managerOptions}
                      onSetManager={onDrop}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
