'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { computePinchCalibration } = require('../lib/calibration');
const { buildEngineArgs, validateAndMergeSettings, DEFAULT_SETTINGS } = require('../lib/settings');

test('computePinchCalibration: normal case (open 0.83, pinch 0.24 -> 0.30)', () => {
  const openSamples = Array.from({ length: 30 }, () => 0.83);
  const pinchSamples = Array.from({ length: 30 }, () => 0.24);
  const result = computePinchCalibration(openSamples, pinchSamples);

  assert.equal(result.ok, true);
  assert.equal(result.open, 0.83);
  assert.equal(result.pinch, 0.24);
  assert.equal(result.suggested, 0.3);
});

test('computePinchCalibration: ignores nulls and non-finite values', () => {
  const openSamples = [
    ...Array.from({ length: 22 }, () => 0.83),
    null,
    undefined,
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ];
  const pinchSamples = [
    null,
    ...Array.from({ length: 22 }, () => 0.24),
    null,
    '0.99',
  ];
  const result = computePinchCalibration(openSamples, pinchSamples);

  assert.equal(result.ok, true);
  assert.equal(result.openCount, 22);
  assert.equal(result.pinchCount, 22);
  assert.equal(result.suggested, 0.3);
});

test('computePinchCalibration: rejects too few valid samples after filtering nulls', () => {
  const openSamples = [...Array.from({ length: 19 }, () => 0.8), null, null];
  const pinchSamples = Array.from({ length: 25 }, () => 0.2);
  const result = computePinchCalibration(openSamples, pinchSamples);

  assert.equal(result.ok, false);
  assert.match(result.error, /at least 20/i);
});

test('computePinchCalibration: rejects inverted data where open <= pinchHigh', () => {
  const openSamples = Array.from({ length: 25 }, () => 0.22);
  const pinchSamples = Array.from({ length: 25 }, () => 0.4);
  const result = computePinchCalibration(openSamples, pinchSamples);

  assert.equal(result.ok, false);
  assert.match(result.error, /larger than/i);
});

test('computePinchCalibration: clamps suggested threshold to [0.15, 0.45]', () => {
  const lowRes = computePinchCalibration(
    Array.from({ length: 20 }, () => 0.5),
    Array.from({ length: 20 }, () => 0.08)
  );
  assert.equal(lowRes.ok, true);
  assert.equal(lowRes.suggested, 0.15);

  const highRes = computePinchCalibration(
    Array.from({ length: 20 }, () => 1.2),
    Array.from({ length: 20 }, () => 0.42)
  );
  assert.equal(highRes.ok, true);
  assert.equal(highRes.suggested, 0.45);
});

test('settings helpers: builds expected CLI flags and validates bounds', () => {
  const argsDefault = buildEngineArgs(DEFAULT_SETTINGS);
  assert.deepEqual(argsDefault, [
    '-m', 'gesture_hci',
    '--mode', 'media',
    '--dry',
    '--arm',
    '--click', '0.25',
    '--cutoff', '3',
    '--beta', '15',
    '--cam', '0',
    '--ws', '8765',
  ]);

  const badPort = validateAndMergeSettings(DEFAULT_SETTINGS, { port: 80 });
  assert.equal(badPort.ok, false);
});
