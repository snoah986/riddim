// Party mode, host side. Hidden unless the user turns it on (avatar menu or
// Ctrl+Shift+P). When on, the host can start a room; guests join from the
// phone app's guest view at /party?room=CODE and request songs.
//
// The backend (backend/party.py) owns the rules: roles, quotas, cooldowns,
// approval and votes. This store polls /api/party/state, feeds approved
// requests into the desktop player's queue (tagged with the guest's name),
// reports the song now playing so quotas free up, and honours guest
// vote-skips. No new backend routes.

import { get, post } from '../api.js';
import { toTrack } from '../format.js';
import { player, current, appendTracks, moveItem, playQueue, next } from './player.svelte.js';
import { session } from './session.svelte.js';
import { ui, go, toast } from './ui.svelte.js';

const MODE_KEY = 'riddim.party.mode';
const ROOM_KEY = 'riddim.party.room';
const POLL_MS = 2000;

const load = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };

export const ROLES = [
  { id: 'guest', label: 'Guest', hint: 'Can request songs' },
  { id: 'dj', label: 'DJ', hint: 'Requests and votes' },
  { id: 'co_dj', label: 'Co-DJ', hint: 'Requests, votes and skips' },
  { id: 'muted', label: 'Muted', hint: 'Can only listen' },
];

export const party = $state({
  enabled: load(MODE_KEY) === true,
  room: load(ROOM_KEY),     // { code, hostToken } while a room is open
  state: null,              // the room's public_state from the backend
  publicUrl: '',            // phone-link address, when the tunnel is on
  lanUrl: '',
  starting: false,
  error: '',
  confirmOff: false,        // "end the party?" dialog
  sheetOpen: false,         // the player pill's quick approval sheet
});

export const partyLive = () => !!(party.enabled && party.room && party.state);
export const connectedGuests = () => (party.state?.guests || []).filter((g) => g.connected);
export const pendingCount = () => party.state?.pending?.length || 0;

export function inviteUrl() {
  const code = party.room?.code;
  if (!code) return '';
  const base = party.publicUrl || party.lanUrl;
  return base ? `${base.replace(/\/$/, '')}/party?room=${encodeURIComponent(code)}` : '';
}

function saveRoom() {
  if (party.room) localStorage.setItem(ROOM_KEY, JSON.stringify(party.room));
  else localStorage.removeItem(ROOM_KEY);
}

// ---- turning Party mode on and off ------------------------------------------
export function setPartyMode(on) {
  if (on) {
    party.enabled = true;
    localStorage.setItem(MODE_KEY, 'true');
    startPolling();
    toast('Party mode on. Find it in the sidebar.', { action: 'Open', onAction: () => go('party') });
    return;
  }
  if (party.room && connectedGuests().length) { party.confirmOff = true; return; }
  turnOff();
}

export const togglePartyMode = () => setPartyMode(!party.enabled);

/** Ends the room (if any) and hides everything party-related. */
export async function turnOff() {
  party.confirmOff = false;
  if (party.room) await closeParty({ quiet: true });
  party.enabled = false;
  party.sheetOpen = false;
  localStorage.setItem(MODE_KEY, 'false');
  stopPolling();
  if (ui.route.name === 'party') go('home');
  toast('Party mode off');
}

// ---- the room ---------------------------------------------------------------
export async function startParty(settings = {}) {
  if (party.starting) return;
  party.starting = true;
  party.error = '';
  try {
    const r = await post('/api/party/create', { host_name: session.account?.name || 'Host', settings });
    party.room = { code: r.code, hostToken: r.host_token };
    saveRoom();
    added.clear();
    party.state = stateOf(r);
    refreshAddress(r.invite_url);
    startPolling();
  } catch (err) {
    party.error = err?.message || 'Couldn’t start the party.';
  } finally {
    party.starting = false;
  }
}

export async function closeParty({ quiet = false } = {}) {
  const room = party.room;
  if (!room) return;
  try { await post('/api/party/close', { code: room.code, host_token: room.hostToken }); } catch { /* already gone */ }
  party.room = null;
  party.state = null;
  party.sheetOpen = false;
  saveRoom();
  added.clear();
  if (!quiet) toast('Party ended');
}

function stateOf(r) {
  const { code, host_name, settings, guests, pending, queue, history, active_track, skip_votes, skip_threshold, skip_requested } = r || {};
  return { code, host_name, settings, guests: guests || [], pending: pending || [], queue: queue || [], history: history || [], active_track, skip_votes, skip_threshold, skip_requested };
}

async function hostAction(path, body, okMessage) {
  const room = party.room;
  if (!room) return false;
  try {
    const r = await post(path, { code: room.code, host_token: room.hostToken, ...body });
    if (r && 'guests' in r) party.state = stateOf(r);
    if (okMessage) toast(okMessage);
    syncQueue();
    return true;
  } catch (err) {
    if (err?.status === 404 && /room/i.test(err.message)) return roomGone(), false;
    toast(err?.status === 403 ? 'This party is controlled from another window.' : (err?.message || 'That didn’t work. Try again.'));
    poll();
    return false;
  }
}

export const approve = (entry) => hostAction('/api/party/approve', { video_id: entry.videoId }, `Added “${entry.title}”`);
export const reject = (entry) => hostAction('/api/party/reject', { video_id: entry.videoId }, `Turned down “${entry.title}”`);
export const setRole = (guest, role) => hostAction('/api/party/role', { guest_id: guest.id, role });
export const kick = (guest) => hostAction('/api/party/kick', { guest_id: guest.id }, `Removed ${guest.name}`);
export const updateSettings = (settings) => hostAction('/api/party/settings', { settings });

export async function approveAll() {
  for (const entry of [...(party.state?.pending || [])]) await approve(entry);
}

function roomGone() {
  if (!party.room) return;
  party.room = null;
  party.state = null;
  party.sheetOpen = false;
  saveRoom();
  added.clear();
  toast('The party ended. Start a new one from the Party page.');
}

// ---- guest addresses --------------------------------------------------------
export async function refreshAddress(fallback) {
  try {
    const r = await get('/api/system/network-info', null, { timeout: 5000 });
    party.publicUrl = r?.publicUrl || '';
    party.lanUrl = r?.lanIp ? `http://${r.lanIp}:${r.port || 5193}` : '';
  } catch {
    if (fallback && !party.lanUrl) {
      try { party.lanUrl = new URL(fallback).origin; } catch { /* ignore */ }
    }
  }
}

// ---- polling and the player -------------------------------------------------
let timer = null;
let polls = 0;
const added = new Set();      // request ids already put in the player's queue
let lastPlayed = null;
let skippedFor = null;

function startPolling() {
  if (timer || !party.enabled) return;
  poll();
  timer = setInterval(poll, POLL_MS);
}
function stopPolling() { clearInterval(timer); timer = null; }

async function poll() {
  const room = party.room;
  if (!room || !party.enabled) return;
  if (polls++ % 15 === 0) refreshAddress();
  try {
    const r = await get('/api/party/state', { code: room.code }, { timeout: 6000 });
    if (party.room?.code !== room.code) return;
    if (!r?.active) return roomGone();
    party.state = stateOf(r);
    syncQueue();
    reportPlaying();
    applySkip();
  } catch { /* backend busy: keep the last state */ }
}

const keyOf = (entry) => `${entry.videoId}:${entry.requested_by || ''}`;

function partyTrack(entry) {
  const t = toTrack({ ...entry, source: 'youtube' });
  if (!t) return null;
  return { ...t, requestedBy: entry.requested_by || 'Guest', partyRequest: true };
}

/** Put newly approved requests into the player's queue, then order the
 *  party songs still waiting by the room's order (priority, then votes). */
function syncQueue() {
  const queued = party.state?.queue || [];
  for (const entry of queued) {
    const key = keyOf(entry);
    if (added.has(key)) continue;
    added.add(key);
    if (player.queue.some((t) => t.videoId === entry.videoId && player.queue.indexOf(t) >= player.index)) continue;
    const track = partyTrack(entry);
    if (!track) continue;
    if (!current()) { playQueue([track]); continue; }
    if (!appendTracks([track])) continue;
    if (entry.priority) moveItem(player.queue.length - 1, player.index + 1);
  }
  reorder(queued);
}

function reorder(queued) {
  const rank = new Map(queued.map((e, i) => [e.videoId, i]));
  const slots = [];
  for (let i = player.index + 1; i < player.queue.length; i++) {
    if (player.queue[i]?.partyRequest && rank.has(player.queue[i].videoId)) slots.push(i);
  }
  if (slots.length < 2) return;
  const want = slots.map((i) => player.queue[i]).sort((a, b) => rank.get(a.videoId) - rank.get(b.videoId));
  want.forEach((track, k) => {
    const from = player.queue.indexOf(track);
    if (from !== slots[k]) moveItem(from, slots[k]);
  });
}

/** Tell the room what is playing, so guest quotas free up and skip votes apply. */
function reportPlaying() {
  const id = current()?.videoId;
  if (!id || id === lastPlayed || !party.room) return;
  lastPlayed = id;
  const room = party.room;
  post('/api/party/played', { code: room.code, host_token: room.hostToken, video_id: id }).catch(() => {});
}

function applySkip() {
  const s = party.state;
  const id = current()?.videoId;
  if (!s?.skip_requested || !id || s.active_track?.videoId !== id || skippedFor === id) return;
  skippedFor = id;
  toast('The room voted to skip');
  next();
}

/** Called when the app starts: resume polling a room left open by a reload. */
export function initParty() {
  if (party.enabled) startPolling();
}

// Report a track change straight away rather than on the next poll.
export function onTrackChange() { if (partyLive()) reportPlaying(); }
