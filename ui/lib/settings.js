'use strict';

const MODES = new Set(['media', 'slides', 'kiosk']);

const DEFAULT_SETTINGS = Object.freeze({
  mode: 'media',
  arm: true,
  autoMode: false,
  fastCursor: false,
  dry: true,
  click: 0.25,
  cutoff: 3.0,
  beta: 15.0,
  cam: 0,
  port: 8765,
  pythonPath: '',
  engineDir: '',
});

const LIMITS = Object.freeze({
  click: { min: 0.1, max: 0.6 },
  cutoff: { min: 0.5, max: 10.0 },
  beta: { min: 0.0, max: 60.0 },
  cam: { min: 0, max: 9 },
  port: { min: 1024, max: 65535 },
});

function isCleanPathString(val) {
  return typeof val === 'string' && !val.includes('\0');
}

function inRange(val, min, max) {
  return typeof val === 'number' && Number.isFinite(val) && val >= min && val <= max;
}

function sanitizeSettingsFromDisk(raw) {
  const out = { ...DEFAULT_SETTINGS };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return out;
  }
  if (typeof raw.mode === 'string' && MODES.has(raw.mode)) out.mode = raw.mode;
  if (typeof raw.arm === 'boolean') out.arm = raw.arm;
  if (typeof raw.autoMode === 'boolean') out.autoMode = raw.autoMode;
  if (typeof raw.fastCursor === 'boolean') out.fastCursor = raw.fastCursor;
  if (typeof raw.dry === 'boolean') out.dry = raw.dry;
  if (inRange(raw.click, LIMITS.click.min, LIMITS.click.max)) {
    out.click = Number(raw.click.toFixed(2));
  }
  if (inRange(raw.cutoff, LIMITS.cutoff.min, LIMITS.cutoff.max)) {
    out.cutoff = Number(raw.cutoff.toFixed(2));
  }
  if (inRange(raw.beta, LIMITS.beta.min, LIMITS.beta.max)) {
    out.beta = Number(raw.beta.toFixed(2));
  }
  if (Number.isInteger(raw.cam) && inRange(raw.cam, LIMITS.cam.min, LIMITS.cam.max)) {
    out.cam = raw.cam;
  }
  if (Number.isInteger(raw.port) && inRange(raw.port, LIMITS.port.min, LIMITS.port.max)) {
    out.port = raw.port;
  }
  if (isCleanPathString(raw.pythonPath)) out.pythonPath = raw.pythonPath.trim();
  if (isCleanPathString(raw.engineDir)) out.engineDir = raw.engineDir.trim();
  return out;
}

function validateAndMergeSettings(current, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return { ok: false, error: 'Settings payload must be an object.' };
  }

  const next = { ...current };
  const allowedKeys = new Set(Object.keys(DEFAULT_SETTINGS));
  for (const key of Object.keys(patch)) {
    if (!allowedKeys.has(key)) {
      return { ok: false, error: `Unknown setting: ${key}` };
    }
  }

  if ('mode' in patch) {
    if (typeof patch.mode !== 'string' || !MODES.has(patch.mode)) {
      return { ok: false, error: 'Invalid mode.' };
    }
    next.mode = patch.mode;
  }
  for (const flag of ['arm', 'autoMode', 'fastCursor', 'dry']) {
    if (flag in patch) {
      if (typeof patch[flag] !== 'boolean') {
        return { ok: false, error: `${flag} must be a boolean.` };
      }
      next[flag] = patch[flag];
    }
  }
  if ('click' in patch) {
    if (!inRange(patch.click, LIMITS.click.min, LIMITS.click.max)) {
      return { ok: false, error: 'click must be between 0.10 and 0.60.' };
    }
    next.click = Number(patch.click.toFixed(2));
  }
  if ('cutoff' in patch) {
    if (!inRange(patch.cutoff, LIMITS.cutoff.min, LIMITS.cutoff.max)) {
      return { ok: false, error: 'cutoff must be between 0.5 and 10.' };
    }
    next.cutoff = Number(patch.cutoff.toFixed(2));
  }
  if ('beta' in patch) {
    if (!inRange(patch.beta, LIMITS.beta.min, LIMITS.beta.max)) {
      return { ok: false, error: 'beta must be between 0 and 60.' };
    }
    next.beta = Number(patch.beta.toFixed(2));
  }
  if ('cam' in patch) {
    if (!Number.isInteger(patch.cam) || !inRange(patch.cam, LIMITS.cam.min, LIMITS.cam.max)) {
      return { ok: false, error: 'cam must be an integer between 0 and 9.' };
    }
    next.cam = patch.cam;
  }
  if ('port' in patch) {
    if (!Number.isInteger(patch.port) || !inRange(patch.port, LIMITS.port.min, LIMITS.port.max)) {
      return { ok: false, error: 'port must be an integer between 1024 and 65535.' };
    }
    next.port = patch.port;
  }
  if ('pythonPath' in patch) {
    if (!isCleanPathString(patch.pythonPath)) {
      return { ok: false, error: 'pythonPath must be a valid string.' };
    }
    next.pythonPath = patch.pythonPath.trim();
  }
  if ('engineDir' in patch) {
    if (!isCleanPathString(patch.engineDir)) {
      return { ok: false, error: 'engineDir must be a valid string.' };
    }
    next.engineDir = patch.engineDir.trim();
  }

  return { ok: true, settings: next };
}

function validateForSpawn(settings) {
  if (!settings.pythonPath || !settings.engineDir) {
    return { ok: false, error: 'Set Python path and engine folder' };
  }
  const checked = validateAndMergeSettings(DEFAULT_SETTINGS, settings);
  if (!checked.ok) return checked;
  return { ok: true, settings: checked.settings };
}

function buildEngineArgs(settings) {
  const args = ['-m', 'gesture_hci', '--mode', settings.mode];
  if (settings.dry) args.push('--dry');
  if (settings.arm) args.push('--arm');
  if (settings.autoMode) args.push('--auto-mode');
  if (settings.fastCursor) args.push('--fast-cursor');
  args.push(
    '--click', String(settings.click),
    '--cutoff', String(settings.cutoff),
    '--beta', String(settings.beta),
    '--cam', String(settings.cam),
    '--ws', String(settings.port)
  );
  return args;
}

module.exports = {
  DEFAULT_SETTINGS,
  LIMITS,
  sanitizeSettingsFromDisk,
  validateAndMergeSettings,
  validateForSpawn,
  buildEngineArgs,
};
