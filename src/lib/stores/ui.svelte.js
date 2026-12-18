// Navigation, layout and transient UI (toasts, context menu).

export const ui = $state({
  route: { name: 'home', params: {} },
  sidebarCollapsed: false,
  panelOpen: false,
  panelTab: 'queue',
  windowWidth: typeof window !== 'undefined' ? window.innerWidth : 1600,
  searchQuery: '',
  shortcutsOpen: false,     // the `?` sheet
});

const back = [];
const fwd = [];
export const nav = $state({ canBack: false, canForward: false });

function sync() { nav.canBack = back.length > 0; nav.canForward = fwd.length > 0; }

export function go(name, params = {}) {
  const cur = ui.route;
  if (cur.name === name && JSON.stringify(cur.params) === JSON.stringify(params)) return;
  back.push({ ...cur, scroll: currentScroll() });
  fwd.length = 0;
  ui.route = { name, params };
  sync();
}

export function goBack() {
  if (!back.length) return;
  fwd.push({ ...ui.route, scroll: currentScroll() });
  ui.route = back.pop();
  sync();
}

export function goForward() {
  if (!fwd.length) return;
  back.push({ ...ui.route, scroll: currentScroll() });
  ui.route = fwd.pop();
  sync();
}

function currentScroll() {
  return document.querySelector('[data-page-scroll]')?.scrollTop || 0;
}

export function togglePanel(tab) {
  if (ui.panelOpen && (!tab || ui.panelTab === tab)) ui.panelOpen = false;
  else { ui.panelOpen = true; if (tab) ui.panelTab = tab; }
}

// ---- toasts ---------------------------------------------------------------
export const toasts = $state({ list: [] });
let toastId = 0;
export function toast(message, { action, onAction, duration = 3000 } = {}) {
  const id = ++toastId;
  toasts.list = [...toasts.list.slice(-2), { id, message, action, onAction }];
  setTimeout(() => dismissToast(id), duration);
  return id;
}
export function dismissToast(id) { toasts.list = toasts.list.filter((t) => t.id !== id); }

// ---- context menu ---------------------------------------------------------
export const menu = $state({ open: false, x: 0, y: 0, items: [] });
export function openMenu(event, items) {
  event.preventDefault();
  event.stopPropagation();
  let x = event.clientX, y = event.clientY;
  if (!x && !y && event.currentTarget?.getBoundingClientRect) {
    const r = event.currentTarget.getBoundingClientRect();
    x = r.left + 24; y = r.top + r.height / 2;
  }
  menu.items = items.filter(Boolean);
  menu.x = x; menu.y = y; menu.open = true;
}
export function closeMenu() { menu.open = false; }
