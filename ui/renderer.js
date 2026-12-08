'use strict';

const RECONNECT_DELAY_MS = 2000;
const ACTION_FLASH_MS = 600;
const HOLD_PULSE_MS = 300;
const HOLD_RING_CIRCUMFERENCE = 2 * Math.PI * 11; // ~69.115

const pillEl = document.getElementById('pill');
const gestureEl = document.getElementById('gesture-label');
const hintEl = document.getElementById('hint-label');
const modeEl = document.getElementById('mode-badge');
const armToggleBtn = document.getElementById('arm-toggle');
const armBubbleEl = document.getElementById('arm-bubble');
const holdRingEl = document.getElementById('hold-ring');
const holdProgressEl = document.getElementById('hold-progress');
const actionFlashEl = document.getElementById('action-flash');
const actionLabelEl = document.getElementById('action-label');

const ghciBridge = window.ghci || null;
const wsUrl =
  ghciBridge && typeof ghciBridge.wsUrl === 'string' && ghciBridge.wsUrl
    ? ghciBridge.wsUrl
    : 'ws://127.0.0.1:8765';

let socket = null;
let reconnectTimer = null;
let flashTimer = null;
let holdPulseTimer = null;

let lastPillStateClass = 'state-offline';
let lastStatusClass = 'status-red';
let lastGestureText = 'Engine offline';
let lastHintVisible = false;
let lastModeText = '';
let lastHoldNorm = null;
let lastRingVisible = false;
let holdCompletedForCurrentHold = false;

let currentConnected = false;
let currentArmed = false;
let lastReportedConnected = null;
let lastReportedArmed = null;
let lastActionT; // undefined until first valid message

function prettifyLabel(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/_/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatGestureText(rawGesture) {
  if (typeof rawGesture !== 'string') return 'Hand ready';
  const trimmed = rawGesture.trim();
  if (!trimmed) return 'Hand ready';
  const upper = trimmed.toUpperCase();
  if (upper === 'NONE' || upper === 'REST') return 'Hand ready';
  return prettifyLabel(trimmed);
}

function setPillStateClass(nextClass) {
  if (nextClass === lastPillStateClass) return;
  pillEl.classList.remove(lastPillStateClass);
  pillEl.classList.add(nextClass);
  lastPillStateClass = nextClass;
}

function setStatusClass(nextClass) {
  if (nextClass === lastStatusClass) return;
  pillEl.classList.remove(lastStatusClass);
  pillEl.classList.add(nextClass);
  lastStatusClass = nextClass;
}

function setGestureText(text) {
  if (text === lastGestureText) return;
  gestureEl.textContent = text;
  lastGestureText = text;
}

function setHintVisible(visible) {
  if (visible === lastHintVisible) return;
  lastHintVisible = visible;
  hintEl.classList.toggle('is-hidden', !visible);
}

function setModeText(text) {
  if (text === lastModeText) return;
  lastModeText = text;
  if (!text) {
    modeEl.textContent = '';
    modeEl.classList.add('is-hidden');
  } else {
    modeEl.textContent = text;
    modeEl.classList.remove('is-hidden');
  }
}

function syncMainState(connected, armed) {
  currentConnected = connected;
  currentArmed = armed;

  armToggleBtn.disabled = !connected;
  armToggleBtn.setAttribute('aria-pressed', connected && armed ? 'true' : 'false');
  armToggleBtn.title = !connected
    ? 'Engine offline'
    : armed
      ? 'Disarm (click to pause)'
      : 'Arm (click to enable)';
  if (armBubbleEl) {
    armBubbleEl.classList.toggle('is-hidden', !connected);
    armBubbleEl.textContent = armed ? 'Disarm' : 'Arm';
  }

  if (
    ghciBridge &&
    typeof ghciBridge.reportState === 'function' &&
    (connected !== lastReportedConnected || armed !== lastReportedArmed)
  ) {
    lastReportedConnected = connected;
    lastReportedArmed = armed;
    ghciBridge.reportState({ connected, armed });
  }
}

function triggerHoldPulse() {
  holdRingEl.classList.remove('is-complete');
  void holdRingEl.offsetWidth;
  holdRingEl.classList.add('is-complete');
  if (holdPulseTimer) clearTimeout(holdPulseTimer);
  holdPulseTimer = setTimeout(() => {
    holdPulseTimer = null;
    holdRingEl.classList.remove('is-complete');
  }, HOLD_PULSE_MS);
}

function updateHoldRing(rawHold) {
  const validHold =
    typeof rawHold === 'number' && Number.isFinite(rawHold)
      ? Math.max(0, Math.min(1, rawHold))
      : null;

  const isVisible = validHold !== null && validHold > 0;
  if (isVisible !== lastRingVisible) {
    lastRingVisible = isVisible;
    holdRingEl.classList.toggle('is-visible', isVisible);
  }

  if (!isVisible) {
    holdCompletedForCurrentHold = false;
    if (lastHoldNorm !== 0) {
      lastHoldNorm = 0;
      holdProgressEl.style.strokeDashoffset = String(HOLD_RING_CIRCUMFERENCE);
    }
    return;
  }

  if (validHold !== lastHoldNorm) {
    lastHoldNorm = validHold;
    const offset = HOLD_RING_CIRCUMFERENCE * (1 - validHold);
    holdProgressEl.style.strokeDashoffset = offset.toFixed(2);
  }

  if (validHold >= 1) {
    if (!holdCompletedForCurrentHold) {
      holdCompletedForCurrentHold = true;
      triggerHoldPulse();
    }
  } else {
    holdCompletedForCurrentHold = false;
  }
}

function showOffline() {
  setPillStateClass('state-offline');
  setStatusClass('status-red');
  setGestureText('Engine offline');
  setHintVisible(false);
  setModeText('');
  updateHoldRing(null);
  syncMainState(false, false);
}

function triggerActionFlash(actionName) {
  const prettyAction = prettifyLabel(actionName);
  if (!prettyAction) return;

  actionLabelEl.textContent = prettyAction;
  actionFlashEl.classList.remove('is-active');
  void actionFlashEl.offsetWidth;
  actionFlashEl.classList.add('is-active');

  if (flashTimer) clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    flashTimer = null;
    actionFlashEl.classList.remove('is-active');
  }, ACTION_FLASH_MS);
}

function sendSetArmed(value) {
  if (!socket || socket.readyState !== WebSocket.OPEN) return;
  socket.send(JSON.stringify({ cmd: 'set_armed', value: Boolean(value) }));
}

function handleEvent(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return;

  // Missing armed (older engine) defaults to armed=true.
  const isArmed = typeof msg.armed === 'boolean' ? msg.armed : true;
  const handSeen = msg.hand === true;

  syncMainState(true, isArmed);

  const modePretty =
    typeof msg.mode === 'string' && msg.mode.trim() ? prettifyLabel(msg.mode) : '';
  setModeText(modePretty);

  if (!isArmed) {
    setPillStateClass('state-disarmed');
    setStatusClass('status-disarmed');
    setGestureText('Disarmed');
    setHintVisible(true);
  } else {
    setPillStateClass('state-armed');
    setStatusClass(handSeen ? 'status-green' : 'status-amber');
    setHintVisible(false);
    setGestureText(handSeen ? formatGestureText(msg.gesture) : 'No hand');
  }

  updateHoldRing(msg.hold);

  const incomingActionT =
    typeof msg.action_t === 'number' && Number.isFinite(msg.action_t)
      ? msg.action_t
      : null;

  if (lastActionT === undefined) {
    lastActionT = incomingActionT;
    return;
  }

  if (incomingActionT !== null && incomingActionT !== lastActionT) {
    lastActionT = incomingActionT;
    if (typeof msg.action === 'string' && msg.action.trim()) {
      triggerActionFlash(msg.action);
    }
  }
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, RECONNECT_DELAY_MS);
}

function connect() {
  if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
    return;
  }

  let ws;
  try {
    ws = new WebSocket(wsUrl);
  } catch {
    showOffline();
    scheduleReconnect();
    return;
  }

  socket = ws;

  ws.addEventListener('message', (event) => {
    let parsed;
    try {
      parsed = JSON.parse(event.data);
    } catch {
      return;
    }
    handleEvent(parsed);
  });

  ws.addEventListener('close', () => {
    if (socket === ws) {
      socket = null;
    }
    showOffline();
    scheduleReconnect();
  });

  ws.addEventListener('error', () => {
    if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
      ws.close();
    }
  });
}

armToggleBtn.addEventListener('click', () => {
  if (!currentConnected) return;
  sendSetArmed(!currentArmed);
});

if (ghciBridge && typeof ghciBridge.onSetArmed === 'function') {
  ghciBridge.onSetArmed((value) => {
    sendSetArmed(value);
  });
}

showOffline();
connect();
