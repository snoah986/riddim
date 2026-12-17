// The song's own music video as the app's backdrop.
//
// Ambient owns one muted <video> (found the same way as theatre mode and kept
// in step with the audio). It shows it, heavily softened, under the album
// colour wash; Now Playing paints frames from that same element onto its own
// canvas, so one stream feeds both and nothing is downloaded twice.

export const backdrop = $state({
  /** @type {HTMLVideoElement | null} */
  el: null,
  ready: false, // frames are flowing and in step with the audio
});
