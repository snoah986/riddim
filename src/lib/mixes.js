// Mix cards from the endless Home feed (GET /api/home/feed), shared by the
// desktop and the phone. A card says how to build its queue; the queue is
// only fetched when the card is played:
//   { type: 'artists', artists: ['A', 'B'] } -> POST /api/mix/compile
//   { type: 'radio', seed: videoId }         -> GET  /api/mix/<videoId>
//   { type: 'genre', genre: 'UK Drill' }      -> GET  /api/home/recommendations?genre=

/** The request that builds a card's queue: { method, path, body? }. */
export function mixRequest(card) {
  if (card?.type === 'artists') return { method: 'POST', path: '/api/mix/compile', body: { artists: card.artists } };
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
