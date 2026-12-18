// When a cover can't load, retry once without any query string (Google image
// hosts serve the bare path), then hide the <img> so the frame shows its
// placeholder instead of the browser's broken-image icon.
export function installImageFallback(root = document) {
  root.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement)) return;
    const src = img.currentSrc || img.src || '';
    const bare = src.split('?')[0];
    if (img.dataset.artRetried !== bare && /^https?:/i.test(src) && src.includes('?')) {
      img.dataset.artRetried = bare;
      img.removeAttribute('srcset');
      img.src = bare;
      return;
    }
    img.style.visibility = 'hidden';
  }, true);
  // A reused <img> (new song, same element) gets a fresh chance.
  root.addEventListener('load', (e) => {
    const img = e.target;
    if (img instanceof HTMLImageElement && img.style.visibility === 'hidden') img.style.visibility = '';
  }, true);
}
