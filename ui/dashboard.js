'use strict';

const bridge = window.ghciDashboard;
const { GESTURE_MAP, MODE_SWITCH_NOTE } = window.GHCI_GESTURES;
const { computePinchCalibration } = window.GHCI_CALIBRATION;

const MAX_LOG_LINES = 100;
const CALIB_STEP_MS = 3000;

const el = {
  engineBadge: document.getElementById('engine-badge'),
  restartBadge: document.getElementById('restart-badge'),
  pathWarning: document.getElementById('path-warning'),
  errorBanner: document.getElementById('error-banner'),
  btnStart: document.getElementById('btn-start'),
  btnStop: document.getElementById('btn-stop'),
  pythonPath: document.getElementById('input-python-path'),
  engineDir: document.getElementById('input-engine-dir'),
  modeButtons: Array.from(document.querySelectorAll('#mode-picker .seg-btn')),
  chkDry: document.getElementById('chk-dry'),
  chkArm: document.getElementById('chk-arm'),
  chkAutoMode: document.getElementById('chk-auto-mode'),
  chkFastCursor: document.getElementById('chk-fast-cursor'),
  rngClick: document.getElementById('rng-click'),
  valClick: document.getElementById('val-click'),
  rngCutoff: document.getElementById('rng-cutoff'),
  valCutoff: document.getElementById('val-cutoff'),
  rngBeta: document.getElementById('rng-beta'),
  valBeta: document.getElementById('val-beta'),
  numCam: document.getElementById('num-cam'),
  numPort: document.getElementById('num-port'),
  mapModeLabel: document.getElementById('map-mode-label'),
  gestureTableBody: document.getElementById('gesture-table-body'),
  gestureSwitchNote: document.getElementById('gesture-switch-note'),
  btnCalibrate: document.getElementById('btn-calibrate'),
  calibStatus: document.getElementById('calib-status'),
  calibKioskHelper: document.getElementById('calib-kiosk-helper'),
  btnStartKioskDry: document.getElementById('btn-start-kiosk-dry'),
  calibProgress: document.getElementById('calib-progress'),
  calibPrompt: document.getElementById('calib-prompt'),
  calibTimer: document.getElementById('calib-timer'),
  calibSamples: document.getElementById('calib-samples'),
  calibBar: document.getElementById('calib-bar'),
  calibResult: document.getElementById('calib-result'),
  resOpen: document.getElementById('res-open'),
  resPinch: document.getElementById('res-pinch'),
  resSuggested: document.getElementById('res-suggested'),
  btnApplyCalib: document.getElementById('btn-apply-calib'),
  calibError: document.getElementById('calib-error'),
  engineLog: document.getElementById('engine-log'),
};

let settings = null;
let engineStatus = { state: 'stopped', pid: null, exitCode: null, restartNeeded: false };
let logLines = [];
let pathSaveTimer = null;
let calibActive = false;
let calibWs = null;
let calibTickTimer = null;
let lastSuggestedClick = null;

function showError(msg) {
  if (!msg) {
    el.errorBanner.textContent = '';
    el.errorBanner.classList.add('is-hidden');
  } else {
    el.errorBanner.textContent = msg;
    el.errorBanner.classList.remove('is-hidden');
  }
}

function renderGestureMap(mode) {
  const rows = GESTURE_MAP[mode] || [];
  el.mapModeLabel.textContent = String(mode || 'media').toUpperCase();
  el.gestureTableBody.textContent = '';

  for (const row of rows) {
    const tr = document.createElement('tr');
    const tdGesture = document.createElement('td');
    tdGesture.textContent = row.gesture;
    const tdAction = document.createElement('td');
    tdAction.textContent = row.action;
    tr.appendChild(tdGesture);
    tr.appendChild(tdAction);
    el.gestureTableBody.appendChild(tr);
  }
  el.gestureSwitchNote.textContent = MODE_SWITCH_NOTE;
}

function renderEngineStatus() {
  const s = engineStatus;
  el.engineBadge.classList.remove('is-stopped', 'is-running', 'is-exited');
  if (s.state === 'running') {
    el.engineBadge.classList.add('is-running');
    el.engineBadge.textContent = `Running (PID ${s.pid ?? '?'})`;
  } else if (s.state === 'exited') {
    el.engineBadge.classList.add('is-exited');
    el.engineBadge.textContent = `Exited (${s.exitCode ?? '?'})`;
  } else {
    el.engineBadge.classList.add('is-stopped');
    el.engineBadge.textContent = 'Stopped';
  }

  el.restartBadge.classList.toggle('is-hidden', !s.restartNeeded);

  const pathsReady = Boolean(
    settings && settings.pythonPath.trim() && settings.engineDir.trim()
  );
  el.pathWarning.classList.toggle('is-hidden', pathsReady);

  const isRunning = s.state === 'running';
  el.btnStart.disabled = isRunning || !pathsReady;
  el.btnStop.disabled = !isRunning;

  updateCalibrationHint();
}

function renderLogs() {
  if (logLines.length === 0) {
    el.engineLog.textContent = 'No engine output yet.';
    return;
  }
  const nearBottom =
    el.engineLog.scrollTop + el.engineLog.clientHeight >= el.engineLog.scrollHeight - 24;
  el.engineLog.textContent = logLines.join('\n');
  if (nearBottom) {
    el.engineLog.scrollTop = el.engineLog.scrollHeight;
  }
}

function renderSettings() {
  if (!settings) return;
  el.pythonPath.value = settings.pythonPath;
  el.engineDir.value = settings.engineDir;

  for (const btn of el.modeButtons) {
    btn.classList.toggle('is-active', btn.dataset.mode === settings.mode);
  }
  renderGestureMap(settings.mode);

  el.chkDry.checked = settings.dry;
  el.chkArm.checked = settings.arm;
  el.chkAutoMode.checked = settings.autoMode;
  el.chkFastCursor.checked = settings.fastCursor;

  el.rngClick.value = String(settings.click);
  el.valClick.textContent = settings.click.toFixed(2);
  el.rngCutoff.value = String(settings.cutoff);
  el.valCutoff.textContent = settings.cutoff.toFixed(1);
  el.rngBeta.value = String(settings.beta);
  el.valBeta.textContent = settings.beta.toFixed(1);

  el.numCam.value = String(settings.cam);
  el.numPort.value = String(settings.port);
  renderEngineStatus();
}

async function savePatch(patch) {
  showError('');
  const res = await bridge.setSettings(patch);
  if (!res || !res.ok) {
    showError((res && res.error) || 'Failed to save settings.');
    renderSettings();
    return false;
  }
  settings = res.settings;
  if (res.status) engineStatus = res.status;
  renderSettings();
  return true;
}

function updateCalibrationHint() {
  if (calibActive) return;
  const inKiosk = Boolean(settings && settings.mode === 'kiosk');
  const isRunning = engineStatus.state === 'running';
  if (!inKiosk || !isRunning) {
    el.calibStatus.textContent =
      'Needs the engine running in Kiosk mode with --ws snapshots.';
    el.calibKioskHelper.classList.remove('is-hidden');
  } else {
    el.calibStatus.textContent =
      'Engine is running in Kiosk mode. Ready to calibrate pinch.';
    el.calibKioskHelper.classList.add('is-hidden');
  }
}

function stopCalibration(resetText) {
  calibActive = false;
  el.btnCalibrate.disabled = false;
  if (calibTickTimer) {
    clearInterval(calibTickTimer);
    calibTickTimer = null;
  }
  if (calibWs) {
    try {
      calibWs.close();
    } catch {}
    calibWs = null;
  }
  el.calibProgress.classList.add('is-hidden');
  if (resetText) {
    updateCalibrationHint();
  }
}

function collectPinchPhase(ws, samples, promptText) {
  return new Promise((resolve) => {
    const startMs = Date.now();
    el.calibPrompt.textContent = promptText;
    el.calibBar.style.width = '0%';
    el.calibTimer.textContent = '3.0 s';
    el.calibSamples.textContent = '0 samples';

    const onMessage = (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (msg && typeof msg === 'object' && typeof msg.pinch === 'number' && Number.isFinite(msg.pinch)) {
        samples.push(msg.pinch);
      }
    };

    ws.addEventListener('message', onMessage);

    calibTickTimer = setInterval(() => {
      const elapsed = Date.now() - startMs;
      const pct = Math.min(100, (elapsed / CALIB_STEP_MS) * 100);
      const rem = Math.max(0, (CALIB_STEP_MS - elapsed) / 1000);
      el.calibBar.style.width = `${pct.toFixed(1)}%`;
      el.calibTimer.textContent = `${rem.toFixed(1)} s`;
      el.calibSamples.textContent = `${samples.length} samples`;

      if (elapsed >= CALIB_STEP_MS) {
        clearInterval(calibTickTimer);
        calibTickTimer = null;
        ws.removeEventListener('message', onMessage);
        resolve();
      }
    }, 80);
  });
}

async function runCalibrationWizard() {
  if (calibActive || !settings) return;

  el.calibError.classList.add('is-hidden');
  el.calibResult.classList.add('is-hidden');
  lastSuggestedClick = null;

  calibActive = true;
  el.btnCalibrate.disabled = true;
  el.calibKioskHelper.classList.add('is-hidden');
  el.calibStatus.textContent = `Connecting to ws://127.0.0.1:${settings.port}...`;

  let ws;
  try {
    ws = new WebSocket(`ws://127.0.0.1:${settings.port}`);
  } catch (err) {
    stopCalibration(false);
    el.calibError.textContent = `Could not open WebSocket: ${err.message}`;
    el.calibError.classList.remove('is-hidden');
    return;
  }
  calibWs = ws;

  let firstSnapshot = null;
  try {
    firstSnapshot = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Timed out waiting for engine snapshots. Start the engine in Kiosk mode first.'));
      }, 2500);

      ws.addEventListener('error', () => {
        clearTimeout(timeout);
        reject(new Error('Could not connect to engine WebSocket. Start the engine in Kiosk mode first.'));
      });

      ws.addEventListener('message', function onFirst(ev) {
        let parsed;
        try {
          parsed = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (parsed && typeof parsed === 'object') {
          clearTimeout(timeout);
          ws.removeEventListener('message', onFirst);
          resolve(parsed);
        }
      });
    });
  } catch (err) {
    stopCalibration(false);
    el.calibError.textContent = err.message;
    el.calibError.classList.remove('is-hidden');
    el.calibKioskHelper.classList.remove('is-hidden');
    return;
  }

  if (firstSnapshot.mode && firstSnapshot.mode !== 'kiosk') {
    stopCalibration(false);
    el.calibError.textContent = `Engine is in "${firstSnapshot.mode}" mode. Switch to Kiosk mode before calibrating pinch.`;
    el.calibError.classList.remove('is-hidden');
    el.calibKioskHelper.classList.remove('is-hidden');
    return;
  }

  el.calibStatus.textContent = 'Collecting pinch snapshots...';
  el.calibProgress.classList.remove('is-hidden');

  const step1 = [];
  const step2 = [];

  await collectPinchPhase(ws, step1, 'Step 1/2: Relax your hand, fingers open, pointing at the camera');
  if (!calibActive) return;

  await collectPinchPhase(ws, step2, 'Step 2/2: Now pinch thumb and index like a normal click');
  if (!calibActive) return;

  stopCalibration(true);

  const result = computePinchCalibration(step1, step2);
  if (!result.ok) {
    el.calibError.textContent = result.error;
    el.calibError.classList.remove('is-hidden');
    return;
  }

  lastSuggestedClick = result.suggested;
  el.resOpen.textContent = result.open.toFixed(2);
  el.resPinch.textContent = result.pinch.toFixed(2);
  el.resSuggested.textContent = result.suggested.toFixed(2);
  el.calibResult.classList.remove('is-hidden');
}

// Event listeners
el.btnStart.addEventListener('click', async () => {
  showError('');
  const res = await bridge.startEngine();
  if (!res || !res.ok) {
    showError((res && res.error) || 'Failed to start engine.');
  }
});

el.btnStop.addEventListener('click', async () => {
  showError('');
  const res = await bridge.stopEngine();
  if (!res || !res.ok) {
    showError((res && res.error) || 'Failed to stop engine.');
  }
});

for (const input of [el.pythonPath, el.engineDir]) {
  input.addEventListener('input', () => {
    if (pathSaveTimer) clearTimeout(pathSaveTimer);
    pathSaveTimer = setTimeout(() => {
      pathSaveTimer = null;
      savePatch({
        pythonPath: el.pythonPath.value,
        engineDir: el.engineDir.value,
      });
    }, 300);
  });
}

for (const btn of el.modeButtons) {
  btn.addEventListener('click', () => {
    savePatch({ mode: btn.dataset.mode });
  });
}

el.chkDry.addEventListener('change', () => savePatch({ dry: el.chkDry.checked }));
el.chkArm.addEventListener('change', () => savePatch({ arm: el.chkArm.checked }));
el.chkAutoMode.addEventListener('change', () => savePatch({ autoMode: el.chkAutoMode.checked }));
el.chkFastCursor.addEventListener('change', () => savePatch({ fastCursor: el.chkFastCursor.checked }));

el.rngClick.addEventListener('input', () => {
  el.valClick.textContent = Number(el.rngClick.value).toFixed(2);
});
el.rngClick.addEventListener('change', () => {
  savePatch({ click: Number(el.rngClick.value) });
});

el.rngCutoff.addEventListener('input', () => {
  el.valCutoff.textContent = Number(el.rngCutoff.value).toFixed(1);
});
el.rngCutoff.addEventListener('change', () => {
  savePatch({ cutoff: Number(el.rngCutoff.value) });
});

el.rngBeta.addEventListener('input', () => {
  el.valBeta.textContent = Number(el.rngBeta.value).toFixed(1);
});
el.rngBeta.addEventListener('change', () => {
  savePatch({ beta: Number(el.rngBeta.value) });
});

el.numCam.addEventListener('change', () => {
  const val = Number.parseInt(el.numCam.value, 10);
  savePatch({ cam: val });
});

el.numPort.addEventListener('change', () => {
  const val = Number.parseInt(el.numPort.value, 10);
  savePatch({ port: val });
});

el.btnCalibrate.addEventListener('click', runCalibrationWizard);

el.btnStartKioskDry.addEventListener('click', async () => {
  showError('');
  if (engineStatus.state === 'running') {
    await bridge.stopEngine();
    await new Promise((r) => setTimeout(r, 350));
  }
  const ok = await savePatch({ mode: 'kiosk', dry: true });
  if (!ok) return;
  const res = await bridge.startEngine();
  if (!res || !res.ok) {
    showError((res && res.error) || 'Failed to start engine in kiosk mode.');
  }
});

el.btnApplyCalib.addEventListener('click', async () => {
  if (lastSuggestedClick === null) return;
  const ok = await savePatch({ click: lastSuggestedClick });
  if (ok) {
    el.calibStatus.textContent = `Applied click threshold ${lastSuggestedClick.toFixed(2)}.`;
  }
});

bridge.onEngineStatus((status) => {
  if (!status || typeof status !== 'object') return;
  engineStatus = status;
  renderEngineStatus();
});

bridge.onEngineLog((entry) => {
  if (!entry || !Array.isArray(entry.lines)) return;
  logLines.push(...entry.lines);
  if (logLines.length > MAX_LOG_LINES) {
    logLines = logLines.slice(logLines.length - MAX_LOG_LINES);
  }
  renderLogs();
});

(async function init() {
  const res = await bridge.getSettings();
  if (res && res.ok) {
    settings = res.settings;
    if (res.status) engineStatus = res.status;
    if (Array.isArray(res.logs)) logLines = res.logs.slice(-MAX_LOG_LINES);
    renderSettings();
    renderLogs();
  } else {
    showError('Could not load settings.');
  }
})();
