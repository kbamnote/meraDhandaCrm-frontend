/**
 * Who appears in chat. Somebody marked inactive no longer works here, so they
 * are not listed, counted or offered anywhere in it. Nothing is deleted: make
 * them active again and their conversation comes back as it was.
 */
export const isInactive = (user) => user?.active === false;

/** The conversations to show: every group, and chats with people still here. */
export const chatsInUse = (convs, usersMap) => convs.filter((c) => c.isGroup || !isInactive(usersMap[c.otherId]));

/** A group's members who are still here. */
export const membersInUse = (members, usersMap) => (members || []).filter((id) => !isInactive(usersMap[id]));
