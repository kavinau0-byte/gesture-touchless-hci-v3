'use strict';

const { WebSocketServer } = require('ws');

const HOST = '127.0.0.1';
const DEFAULT_PORT = 8765;
const TICK_HZ = 30;
const TICK_MS = Math.round(1000 / TICK_HZ);

const DISARMED_DURATION_S = 6;
const ARMED_DURATION_S = 20;
const HOLD_CLIMB_S = 1.5;

const MODES = ['media', 'slides', 'kiosk'];
const GESTURES = ['open_palm', 'fist', 'NONE', 'thumb_up', 'peace', 'REST', 'point'];
const ACTIONS = ['play_pause', 'next_track', 'volume_up', 'next_slide', 'scroll_down'];

function parsePort(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--port' && i + 1 < argv.length) {
      const parsed = Number.parseInt(argv[i + 1], 10);
      if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) {
        return parsed;
      }
      throw new Error(`Invalid --port value: ${argv[i + 1]}`);
    }
    if (arg.startsWith('--port=')) {
      const raw = arg.slice('--port='.length);
      const parsed = Number.parseInt(raw, 10);
      if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) {
        return parsed;
      }
      throw new Error(`Invalid --port value: ${raw}`);
    }
  }
  return DEFAULT_PORT;
}

const port = parsePort(process.argv.slice(2));
const wss = new WebSocketServer({ host: HOST, port });

const startMs = Date.now();
let armed = false;
let phaseStartMs = startMs;
let lastActionIndex = -1;
let lastAction = null;
let lastActionT = null;
let holdActionTriggered = false;

function buildEvent(nowMs) {
  const elapsed = (nowMs - startMs) / 1000;
  const t = Number(elapsed.toFixed(3));
  let phaseElapsed = (nowMs - phaseStartMs) / 1000;

  // Automatic arming / disarming cycle (~6 s disarmed, ~20 s armed).
  if (!armed && phaseElapsed >= DISARMED_DURATION_S) {
    armed = true;
    phaseStartMs = nowMs;
    phaseElapsed = 0;
    holdActionTriggered = false;
  } else if (armed && phaseElapsed >= ARMED_DURATION_S) {
    armed = false;
    phaseStartMs = nowMs;
    phaseElapsed = 0;
    holdActionTriggered = false;
  }

  const mode = MODES[Math.floor(elapsed / 20) % MODES.length];

  let hand = true;
  let gesture = null;
  let hold = null;

  if (!armed) {
    // Disarmed: idle first, then hold open palm climbs 0 -> 1 over 1.5 s (with a brief 1.0 beat before arming).
    const wakeStart = DISARMED_DURATION_S - HOLD_CLIMB_S - 0.2;
    if (phaseElapsed >= wakeStart) {
      hand = true;
      gesture = 'open_palm';
      hold = Number(Math.min(1, (phaseElapsed - wakeStart) / HOLD_CLIMB_S).toFixed(3));
    } else {
      hand = phaseElapsed >= 1.2;
      gesture = hand ? 'NONE' : null;
      hold = null;
    }
  } else {
    // Armed: occasionally drop hand for 2 s every 10 s, otherwise cycle gestures and fake holds.
    hand = (phaseElapsed % 10) < 8;
    const holdWindowGrace = 0.2;
    const inFirstHold = phaseElapsed >= 6 && phaseElapsed < 6 + HOLD_CLIMB_S + holdWindowGrace;
    const inSecondHold = phaseElapsed >= 16 && phaseElapsed < 16 + HOLD_CLIMB_S + holdWindowGrace;

    if (inFirstHold || inSecondHold) {
      hand = true;
      gesture = 'peace';
      const winStart = inSecondHold ? 16 : 6;
      const progress = Math.min(1, (phaseElapsed - winStart) / HOLD_CLIMB_S);
      hold = Number(progress.toFixed(3));
      if (progress >= 1 && !holdActionTriggered) {
        holdActionTriggered = true;
        lastAction = 'toggle_fullscreen';
        lastActionT = t;
      }
    } else {
      holdActionTriggered = false;
      gesture = hand ? GESTURES[Math.floor(elapsed / 2) % GESTURES.length] : null;
      hold = null;
    }

    const actionBucket = Math.floor(elapsed / 6);
    if (actionBucket > 0 && actionBucket - 1 > lastActionIndex) {
      lastActionIndex = actionBucket - 1;
      lastAction = ACTIONS[lastActionIndex % ACTIONS.length];
      lastActionT = t;
    }
  }

  const fps = Number((29.5 + Math.random() * 1.0).toFixed(1));
  const cursor = hand
    ? [
        Number((0.5 + 0.25 * Math.sin(elapsed * 1.4)).toFixed(3)),
        Number((0.5 + 0.2 * Math.cos(elapsed * 1.1)).toFixed(3)),
      ]
    : null;

  return {
    v: 1,
    t,
    mode,
    armed,
    hand,
    gesture,
    hold,
    pinch: armed && hand && gesture === 'point' ? 0.85 : null,
    cursor,
    fps,
    action: lastAction,
    action_t: lastActionT,
  };
}

function broadcastNow() {
  if (wss.clients.size === 0) return;
  const payload = JSON.stringify(buildEvent(Date.now()));
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      client.send(payload);
    }
  }
}

wss.on('listening', () => {
  console.log(`Mock GHCI WebSocket server listening on ws://${HOST}:${port} (${TICK_HZ} Hz)`);
});

wss.on('connection', (ws) => {
  console.log('Client connected');

  ws.on('message', (data) => {
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return;

    if (msg.cmd === 'set_armed' && typeof msg.value === 'boolean') {
      armed = msg.value;
      phaseStartMs = Date.now();
      holdActionTriggered = false;
      console.log(`Received set_armed=${armed}`);
      broadcastNow();
    }
  });

  ws.on('close', () => {
    console.log('Client disconnected');
  });
});

const timer = setInterval(broadcastNow, TICK_MS);

function shutdown() {
  clearInterval(timer);
  wss.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
