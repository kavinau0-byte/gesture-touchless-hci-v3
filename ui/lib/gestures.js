(function initGestures(root) {
  'use strict';

  const GESTURE_MAP = {
    media: [
      { gesture: 'Open palm (hold)', action: 'Play / Pause' },
      { gesture: 'Fist (hold)', action: 'Mute' },
      { gesture: 'Thumb up / down', action: 'Volume up / down' },
      { gesture: 'Peace (hold)', action: 'Fullscreen (f)' },
      { gesture: 'Swipe right / left', action: 'Next / Previous track' },
    ],
    slides: [
      { gesture: 'Swipe right / left', action: 'Right / Left arrow' },
      { gesture: 'Peace (hold)', action: 'Start slideshow (F5)' },
      { gesture: 'Open palm (hold)', action: 'Blank screen (b)' },
      { gesture: 'Thumb up / down', action: 'Volume' },
    ],
    kiosk: [
      { gesture: 'Index point', action: 'Move cursor' },
      { gesture: 'Pinch', action: 'Click' },
      { gesture: 'Open palm', action: 'Rest' },
    ],
  };

  const MODE_SWITCH_NOTE = 'Point and hold ~1 s = switch media/slides';

  const exported = { GESTURE_MAP, MODE_SWITCH_NOTE };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    root.GHCI_GESTURES = exported;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
