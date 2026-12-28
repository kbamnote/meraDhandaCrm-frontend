import { useCallback, useEffect, useState } from 'react';
import api from '../services/api';

/**
 * Whose tasks the signed-in person may see and give: everyone for an admin,
 * otherwise their own team. The server refuses anybody else; this only keeps
 * names that would be refused out of the lists people choose from.
 */
export function useTaskScope(ask = true) {
  const [ids, setIds] = useState(null);
  useEffect(() => {
    if (!ask) return undefined;
    let live = true;
    Promise.resolve()
      .then(() => api.get('/daily-tasks/scope'))
      .then(({ data }) => { if (live && data?.all === false && Array.isArray(data.ids)) setIds(new Set(data.ids.map(String))); })
      .catch(() => {});
    return () => { live = false; };
  }, [ask]);
  return useCallback((id) => !ids || ids.has(String(id)), [ids]);
}
