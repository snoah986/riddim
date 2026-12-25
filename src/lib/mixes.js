// Mix cards from the endless Home feed (GET /api/home/feed), shared by the
// desktop and the phone. A card says how to build its queue; the queue is
// only fetched when the card is played:
//   { type: 'artists', artists: ['A', 'B'] } -> POST /api/mix/compile
//   { type: 'radio', seed: videoId }         -> GET  /api/mix/<videoId>
//   { type: 'genre', genre: 'UK Drill' }      -> GET  /api/home/recommendations?genre=

const BROWSE_ID = /^UC[A-Za-z0-9_-]{8,}$/;

/** One artist in a blend: keep the provider ID so a compile picks the exact artist. */
export function artistRef(a) {
  const name = (typeof a === 'string' ? a : a?.name || a?.title || '').trim();
  const rawId = typeof a?.id === 'string' ? a.id.trim() : '';
  return { id: BROWSE_ID.test(rawId) ? rawId : null, name, thumbnail: a?.thumbnail || null };
}

/** Stable key for picked artists: the ID when known, else the name. */
export function artistKey(a) {
  const ref = artistRef(a);
  return ref.id ? 'id:' + ref.id : 'name:' + ref.name.toLowerCase();
}

/** The artist list sent to POST /api/mix/compile, in display order. */
export function cardArtistRefs(card) {
  const names = Array.isArray(card?.artists) ? card.artists : [];
  const refs = Array.isArray(card?.artistRefs) ? card.artistRefs : [];
  return names.map((name, i) => {
    const ref = refs[i];
    return artistRef(ref && typeof ref === 'object' ? { ...ref, name: ref.name || name } : name);
  }).filter((ref) => ref.name);
}

/** A remembered "Your blends" card for 2 to 5 artists. */
export function makeBlendCard(artists) {
  const list = artists || [];
  const refs = list.map(artistRef).filter((ref) => ref.name);
  const names = refs.map((ref) => ref.name);
  const keys = refs.map((ref) => (ref.id ? `id:${ref.id.toLowerCase()}` : `name:${ref.name.toLowerCase()}`)).sort();
  return {
    id: 'blend:' + keys.join('|'),
    type: 'artists',
    artists: names,
    artistRefs: refs,
    title: names.length > 2 ? `${names.slice(0, -1).join(', ')} & ${names.at(-1)}` : names.join(' + '),
    subtitle: 'Your blend',
    thumbnail: (list.find((a) => a && a.thumbnail) || {}).thumbnail || null,
  };
}

/** The request that builds a card's queue: { method, path, body? }. */
export function mixRequest(card) {
  if (card?.type === 'artists') return { method: 'POST', path: '/api/mix/compile', body: { artists: cardArtistRefs(card) } };
  if (card?.type === 'radio') return { method: 'GET', path: `/api/mix/${encodeURIComponent(card.seed)}` };
  if (card?.type === 'genre') return { method: 'GET', path: `/api/home/recommendations?genre=${encodeURIComponent(card.genre)}` };
  return null;
}

/** A stable hue (0-359) per mix, so a card without art still has its own colour. */
export function mixHue(seed) {
  let h = 0;
  for (const ch of String(seed || '')) h = (h * 31 + ch.codePointAt(0)) % 3600;
  return Math.round(h / 10);
}

/** Initials for a blend tile: "Nines + Skrapz" -> ["N", "S"]. */
export function mixInitials(card) {
  const names = card?.artists?.length ? card.artists : [card?.genre || card?.title || '?'];
  return names.slice(0, 3).map((name) => (String(name).trim()[0] || '?').toUpperCase());
}

/** Keep a section only once, by id (pages are fetched again after a refresh). */
export function appendSections(existing, incoming) {
  const seen = new Set(existing.map((s) => s.id));
  return [...existing, ...(incoming || []).filter((s) => s?.id && s.items?.length && !seen.has(s.id) && seen.add(s.id))];
}
