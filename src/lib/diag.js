// A small in-memory log of what the backdrop and lyrics did, for Settings >
// About > Diagnostics. Nothing leaves the PC unless the user copies it.

const lines = [];

/** @param {string} area  e.g. 'backdrop', 'lyrics' */
export function diag(area, message) {
  const t = new Date().toTimeString().slice(0, 8);
  lines.push(`${t} [${area}] ${message}`);
  if (lines.length > 120) lines.shift();
}

export function diagLines() { return lines.slice(); }
