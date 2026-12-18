/** "3:45" / "1:02:03" / 225 → seconds. */
export function toSeconds(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const parts = String(value || '').trim().split(':').map(Number);
  if (!parts.length || parts.some((n) => !Number.isFinite(n))) return 0;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

/** seconds → "3:05" or "1:02:03". */
export function clock(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

/** Query params the backend used to tack onto artwork URLs. Google's image
 *  hosts don't know them and can refuse the image, so drop them. */
const JUNK_PARAMS = /[?&](?:w|h|resize)=[^&#]*/g;

/** Strip the backend's made-up size params, keeping any real ones (sqp, rs). */
export function cleanArt(url) {
  if (!url || typeof url !== 'string') return url;
  if (!/[?&](?:w|h|resize)=/.test(url)) return url;
  const [base, ...rest] = url.split('#');
  const q = base.indexOf('?');
  if (q < 0) return url;
  const kept = base.slice(q).replace(JUNK_PARAMS, '').replace(/^&/, '');
  const clean = base.slice(0, q) + (kept && kept !== '?' ? (kept.startsWith('?') ? kept : `?${kept}`) : '');
  return rest.length ? `${clean}#${rest.join('#')}` : clean;
}

/** Larger YouTube artwork from a thumbnail URL. */
export function art(url, size = 544) {
  url = cleanArt(url);
  if (!url) return url;
  if (/googleusercontent\.com|ggpht\.com/.test(url)) {
    if (/=w\d+-h\d+/.test(url)) return url.replace(/=w\d+-h\d+[^&?#]*/, `=w${size}-h${size}-l90-rj`);
    if (/=s\d+/.test(url)) return url.replace(/=s\d+/, `=s${size}`);
  }
  return url;
}

export function bytes(n) {
  const v = Number(n) || 0;
  if (v < 1024 ** 2) return `${Math.max(1, Math.round(v / 1024))} KB`;
  if (v < 1024 ** 3) return `${(v / 1024 ** 2).toFixed(1)} MB`;
  return `${(v / 1024 ** 3).toFixed(2)} GB`;
}

// Artist names arrive as a string, an { name } object, an artists list or an
// uploader field depending on the source; take the first real name.
function artistName(item) {
  const text = (v) => {
    const t = (typeof v === 'string' ? v : (v && typeof v === 'object' ? (v.name || v.text || '') : '')).trim();
    return /^unknown( artist)?$/i.test(t) ? '' : t;
  };
  const listed = Array.isArray(item.artists) ? item.artists.map(text).filter(Boolean).join(', ') : text(item.artists);
  return text(item.artist) || listed || text(item.author) || text(item.channel) || text(item.uploader) || text(item.user?.username);
}
function artistIdOf(item) {
  if (item.artistId) return item.artistId;
  const first = Array.isArray(item.artists) ? item.artists.find((a) => a && a.id) : null;
  return first?.id || item.artist?.id || null;
}

/** Normalise any song-shaped payload from the backend into one track object. */
export function toTrack(item) {
  if (!item) return null;
  const videoId = item.videoId || item.id;
  if (!videoId || !item.title) return null;
  return {
    videoId: String(videoId),
    title: item.title,
    artist: artistName(item),
    artistId: artistIdOf(item),
    album: item.album || '',
    albumId: item.albumId || null,
    thumbnail: item.thumbnail || item.artwork || null,
    duration: toSeconds(item.duration),
    source: item.source || 'youtube',
    ...(item.stream ? { stream: item.stream } : {}),
    // Playlist rows only: the row's own id, for reorder and remove.
    ...(item.setVideoId ? { setVideoId: String(item.setVideoId) } : {}),
  };
}

export function greeting(name, date = new Date()) {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/London' }).format(date));
  const first = (name || '').split(' ')[0];
  const who = first ? `, ${first}` : '';
  if (hour < 5) return `Late one${who}?`;
  if (hour < 12) return `Good morning${who}`;
  if (hour < 18) return `Good afternoon${who}`;
  return `Good evening${who}`;
}
