(function initCalibration(root) {
  'use strict';

  const MIN_SAMPLES = 20;
  const MIN_THRESHOLD = 0.15;
  const MAX_THRESHOLD = 0.45;

  function filterFiniteNumbers(values) {
    if (!Array.isArray(values)) return [];
    const out = [];
    for (let i = 0; i < values.length; i += 1) {
      const v = values[i];
      if (typeof v === 'number' && Number.isFinite(v)) {
        out.push(v);
      }
    }
    return out;
  }

  function median(sorted) {
    const mid = Math.floor(sorted.length / 2);
    if (sorted.length % 2 === 1) {
      return sorted[mid];
    }
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function percentile(sorted, p) {
    if (sorted.length === 1) return sorted[0];
    const pos = p * (sorted.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    if (lo === hi) return sorted[lo];
    const frac = pos - lo;
    return sorted[lo] + frac * (sorted[hi] - sorted[lo]);
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function computePinchCalibration(step1Samples, step2Samples) {
    const openSamples = filterFiniteNumbers(step1Samples);
    const pinchSamples = filterFiniteNumbers(step2Samples);

    if (openSamples.length < MIN_SAMPLES || pinchSamples.length < MIN_SAMPLES) {
      return {
        ok: false,
        error: `Need at least ${MIN_SAMPLES} samples per step (got ${openSamples.length} open, ${pinchSamples.length} pinch).`,
      };
    }

    const openSorted = openSamples.slice().sort((a, b) => a - b);
    const pinchSorted = pinchSamples.slice().sort((a, b) => a - b);

    const open = median(openSorted);
    const pinchHigh = percentile(pinchSorted, 0.9);

    if (open <= pinchHigh) {
      return {
        ok: false,
        error: `Open hand (${open.toFixed(2)}) must be larger than closed pinch (${pinchHigh.toFixed(2)}).`,
      };
    }

    const rawSuggested = Math.min(pinchHigh * 1.25, open * 0.5);
    const suggested = Number(clamp(rawSuggested, MIN_THRESHOLD, MAX_THRESHOLD).toFixed(2));

    return {
      ok: true,
      open: Number(open.toFixed(3)),
      pinch: Number(pinchHigh.toFixed(3)),
      suggested,
      openCount: openSamples.length,
      pinchCount: pinchSamples.length,
    };
  }

  const exported = { computePinchCalibration, MIN_SAMPLES };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    root.GHCI_CALIBRATION = exported;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
