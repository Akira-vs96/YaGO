export const VALID_TABS = ['taxi', 'food', 'scooter', 'history', 'profile', 'office'];

export function tabFromPath(pathname = '/') {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (normalized === '/') return { found: true, tab: 'taxi' };
  const slug = normalized.slice(1);
  if (VALID_TABS.includes(slug)) return { found: true, tab: slug };
  return { found: false, tab: null };
}

export function pathFromTab(tab) {
  return tab === 'taxi' ? '/' : `/${tab}`;
}
