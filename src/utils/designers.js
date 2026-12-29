import { isInactive } from './chatPeople';

/** Who is on the design team: the staff record decides, on every page that lists them. */
export const isDesigner = (user) => user.role === 'designer' || user.customRole === 'designer';

/** The design team as it is now, without anybody who has left. */
export const workingDesigners = (users) => Object.entries(users)
  .map(([id, user]) => ({ ...user, id }))
  .filter((user) => isDesigner(user) && !isInactive(user));

/**
 * The jobs given to one designer, finished ones included, cancelled ones not.
 * The id decides. The name is only for old jobs that were saved without one.
 */
export function jobsOfDesigner(jobs, designer) {
  const name = String(designer.name || '').trim().toLowerCase();
  return jobs.filter((job) => {
    if (job.stage === 'cancelled') return false;
    if (job.designerId) return String(job.designerId) === designer.id;
    return !!name && String(job.designerName || '').trim().toLowerCase() === name;
  });
}
