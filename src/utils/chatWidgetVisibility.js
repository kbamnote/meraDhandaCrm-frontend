export const CHAT_WIDGET_RESTORE = 'meradhanda:restore-chat-widget';
const key = id => `meradhanda:chat-widget-dismissed:${id || 'guest'}`;
export function widgetDismissed(id) { try { return localStorage.getItem(key(id)) === '1'; } catch { return false; } }
export function dismissWidget(id) { try { localStorage.setItem(key(id), '1'); } catch { /* session state still hides it */ } }
export function restoreWidget(id) { try { localStorage.removeItem(key(id)); } catch { /* event still restores it */ } window.dispatchEvent(new window.CustomEvent(CHAT_WIDGET_RESTORE, { detail: { userId: id } })); }
