// Party Mode, guest side. Same host API, guest role: join by room code,
// request songs from search (subject to cooldown, quota and optional
// approval), and upvote queued requests when democratic upvoting is on.
// Transport stays host-only. Every guest call carries guest_token.

import { S, request, withToken, getBase, showToast, showScreen } from './app.svelte.js';
import { getItem, setItem, removeItem } from './storage.js';

export const P = $state({
  party: null,         // the room as the host reports it
  guest: null,         // { id, token, name, role, code }
  cooldown: 0,
  voted: [],           // video ids this guest upvoted
  playNext: false,
  skipVoted: false,
  skipFor: null,
  results: [],         // last party search
  added: [],           // ids requested from the results
  searching: false,
  searchError: '',
  joinCode: '',        // the join overlay shows while this is set
  joining: false,
});

let partyTimer = null, cooldownTick = null;

export const partyActive = () => !!(P.party && P.party.active && P.guest);
function partyParams() { const params = new URLSearchParams(location.search); return (params.get('party') || params.get('room') || '').toUpperCase(); }

function setCooldown(seconds) { P.cooldown = Math.max(0, Number(seconds) || 0); }
function tickCooldown() {
  if (P.cooldown <= 0) { clearInterval(cooldownTick); cooldownTick = null; setCooldown(0); return; }
  setCooldown(P.cooldown - 1);
}
function startCooldown(seconds) { setCooldown(seconds || 30); if (!cooldownTick) cooldownTick = setInterval(tickCooldown, 1000); }

export async function joinParty(code, name) {
  P.joining = true;
  try {
    const data = await request('/api/party/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, name }) });
    if (!data || data.success !== true || !data.guest_id) throw Error('Join was not accepted');
    P.guest = { id: data.guest_id, token: data.guest_token || '', name: data.name, role: 'guest', code };
    setItem('myriddim.partyGuest', JSON.stringify(P.guest));
    P.party = { active: true, ...(P.party || {}), ...data };
    P.joinCode = '';
    enterPartyMode();
    showToast(`Joined ${code}`);
  } catch (error) {
    showToast((error && error.message) || 'Could not join');
  } finally { P.joining = false; }
}

export function enterPartyMode() {
  showScreen('party');
  if (partyTimer) clearInterval(partyTimer);
  partyTimer = setInterval(partySync, 1500);
}

async function partySync() {
  const guest = P.guest;
  if (!guest) return;
  try {
    const response = await fetch(`${getBase()}/api/party/queue?code=${encodeURIComponent(guest.code)}&guest_id=${encodeURIComponent(guest.id)}&guest_token=${encodeURIComponent(guest.token || '')}`, withToken());
    if (response.status === 401) { // kicked or room closed: drop the session
      removeItem('myriddim.partyGuest'); P.guest = null; P.party = null;
      if (partyTimer) { clearInterval(partyTimer); partyTimer = null; }
      showToast('You were removed from the party');
      if (S.screen === 'party') showScreen('home');
      return;
    }
    if (!response.ok) return;
    const data = await response.json();
    P.party = { ...(P.party || {}), ...data };
    if (data.guest?.role && P.guest) P.guest.role = data.guest.role;
    if (typeof data.remaining_cooldown === 'number') setCooldown(data.remaining_cooldown);
    const activeId = data.active_track?.videoId || null;
    if (P.skipFor !== activeId) { P.skipFor = activeId; P.skipVoted = false; }
  } catch { /* offline */ }
}

export async function voteTrack(videoId) {
  const guest = P.guest;
  if (!guest || !videoId) return;
  try {
    const data = await request('/api/party/vote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: guest.code, guest_id: guest.id, guest_token: guest.token || '', video_id: videoId }) });
    if (data.votes !== undefined) P.voted = P.voted.includes(videoId) ? P.voted.filter((id) => id !== videoId) : [...P.voted, videoId];
    P.party = { ...(P.party || {}), ...data };
  } catch (error) { showToast((error && error.message) || 'Vote failed'); }
}

export async function requestTrack(videoId, playNext = P.playNext) {
  const guest = P.guest;
  if (!guest) return;
  const item = P.results.find((track) => (track.videoId || track.id) === videoId);
  if (!item) return;
  try {
    const data = await request('/api/party/request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: guest.code, guest_id: guest.id, guest_token: guest.token || '', track: { ...$state.snapshot(item), play_next: !!playNext } }) });
    P.added = [...P.added, videoId];
    if (typeof data.remaining_cooldown === 'number') startCooldown(data.remaining_cooldown || 30);
    const pending = data.entry?.status === 'pending';
    showToast(pending ? 'Sent to host for approval' : 'Added to queue');
    P.party = { ...(P.party || {}), ...data };
  } catch (error) {
    showToast((error && error.message) || 'Request failed');
  }
}

export async function voteSkip() {
  const guest = P.guest;
  if (!guest || !P.party?.active_track?.videoId) return;
  try {
    const data = await request('/api/party/skip', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: guest.code, guest_id: guest.id, guest_token: guest.token || '' }) });
    P.skipVoted = !!data.skip_requested || (Number(data.votes) > 0 && Number(data.votes) >= Number(data.threshold));
    P.party = { ...(P.party || {}), ...data };
    showToast(data.skip_requested ? 'Skip threshold reached' : `Skip vote ${data.votes}/${data.threshold}`);
  } catch (error) { showToast((error && error.message) || 'Skip vote failed'); }
}

let searchId = 0;
export async function partySearch(query) {
  query = String(query || '').trim();
  if (!query) return;
  const id = ++searchId;
  P.searching = true; P.searchError = '';
  try {
    // A guest is not a paired phone: the room code and guest token let it search.
    const guest = P.guest || {};
    const guestAuth = guest.code ? `&code=${encodeURIComponent(guest.code)}&guest_id=${encodeURIComponent(guest.id)}&guest_token=${encodeURIComponent(guest.token || '')}` : '';
    const data = await request('/api/search?filter=songs&q=' + encodeURIComponent(query) + guestAuth, { timeout: 25000 });
    if (id !== searchId) return;
    P.results = (data.songs || data.results || []).slice(0, 20);
  } catch {
    if (id === searchId) { P.results = []; P.searchError = 'Search needs the player online. Open the player, then try again.'; }
  } finally { if (id === searchId) P.searching = false; }
}

export const requestsBlocked = () => {
  const used = P.party?.unplayed_count || 0;
  const quota = P.party?.quota;
  return !!((quota && used >= quota) || P.cooldown > 0 || P.guest?.role === 'muted');
};

export function initParty() {
  const fromLink = partyParams();
  const saved = (() => { try { return JSON.parse(getItem('myriddim.partyGuest') || 'null'); } catch { return null; } })();
  if (fromLink) P.joinCode = fromLink;
  else if (saved && saved.code && saved.id) {
    P.guest = saved;
    P.party = { active: true, code: saved.code };
    enterPartyMode();
    partySync();
  }
}

export function partyCleanup() { clearInterval(partyTimer); }
