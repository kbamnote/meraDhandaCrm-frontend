/** The pages drawn from a settings table, or a placeholder where there is none. */
import ResourcePage from './ResourcePage';
import PageStub from './PageStub';
import { RESOURCES } from '../../config/resources';

const ALIASES = { 'manage-depts': 'dept-mgmt' };

export default function ResourceRoute({ path, title, legacyId, dbPath }) {
  const config = RESOURCES[path] || RESOURCES[ALIASES[path]];
  return config ? <ResourcePage config={config} /> : <PageStub title={title} legacyId={legacyId} dbPath={dbPath} />;
}
