# Gesture-Based Interface for Touchless Human-Computer Interaction

Control a computer with hand gestures and no physical contact, using only a standard webcam. The camera feed goes to [MediaPipe Hands](https://developers.google.com/mediapipe), which predicts 21 hand landmarks per frame. The code turns those landmarks into gestures and sends the matching mouse or keyboard action with PyAutoGUI. The repo also includes a floating Electron pill/dashboard UI that shows live engine state over WebSocket.

## Quick start (Windows)

Requirements:
- Windows 10/11
- Python 3.11 exactly (not 3.12/3.13/3.14; pinned `mediapipe==0.10.14` has no wheels for them)
- Node.js 18+ LTS
- A webcam
- Install Python 3.11 from python.org and tick "py launcher"

```powershell
git clone https://github.com/kavinau0-byte/gesture-touchless-hci-v3
cd gesture-touchless-hci-v3
.\setup.ps1
.\start.ps1
```

- `.\setup.ps1` is one-time (idempotent; safe to run again).
- `.\start.ps1` is for daily use. Add `-Dry` to test without controlling the computer.
- If PowerShell blocks scripts, run this in the same PowerShell window (applies only to that window): `Set-ExecutionPolicy -Scope Process Bypass`

## How to use

- With `--arm`, the engine starts **DISARMED**. Hold an open palm for 1.5 s to arm.
- After 8 s with no hand, the engine auto-disarms (when `--arm` is enabled).
- The pill power icon or tray "Armed" checkbox toggles arm/disarm (sends a WebSocket command).
- `--auto-mode` switches `media`/`slides` from the foreground app: PowerPoint/LibreOffice Impress/Google Slides title -> slides; Spotify/VLC/Windows Media Player/YouTube/Netflix/Prime Video title -> media. Unknown foreground keeps the current mode.

Gestures (from the current rule-based controller):

| Gesture | Media mode | Slides mode | Kiosk mode |
|---|---|---|---|
| Open palm (hold) | Play / Pause | Black screen | Rest (cursor stops) |
| Fist (hold) | Mute | - | - |
| Thumb up / down | Volume + / - | Volume + / - | - |
| Peace sign (hold) | Fullscreen | Start slideshow (F5) | - |
| Swipe right / left (open palm) | Next / previous track | Next / previous slide | - |
| Index finger point (hold ~1 s) | Switch mode | Switch mode | - |
| Index finger point | - | - | Move cursor |
| Pinch thumb + index | - | - | Click |

One-shot gestures fire once per hold. Lower your hand or change gesture to re-arm.

## The pill and the dashboard

The Electron UI (`ui/`) is a floating, always-on-top pill that shows live engine state over WebSocket:
- status dot (connection/hand state), mode badge, gesture name, hold ring, and power button (arm/disarm)
- action feedback when the engine fires an action

Open the dashboard from the tray menu (**Open dashboard**), or run from `ui/`:

```bash
npm start -- --open-dashboard
```

The dashboard provides mode selection, engine start/stop controls, sliders/settings, a gesture map, and a calibration wizard. See [`ui/README.md`](ui/README.md) for UI details and settings mapping.

Screenshots:

![Pill disarmed](ui/docs/screenshots/pill-disarmed.png)
![Pill armed](ui/docs/screenshots/pill-armed.png)
![Pill offline](ui/docs/screenshots/pill-offline.png)
![Dashboard](ui/docs/screenshots/dashboard.png)

## Advanced / CLI flags

Run with `python gesture_control.py ...` or `python -m gesture_hci ...` (`gesture_control.py` is a wrapper).

- `--mode {media,slides,kiosk}`: starting mode (default: `media`).
- `--dry`: show overlay/camera but do not send keystrokes or mouse input.
- `--cam N`: camera index (default: `0`).
- `--click R`: kiosk pinch ratio that clicks; lower = tighter pinch (default: `0.25`).
- `--cutoff F`: kiosk One-Euro min cutoff; lower = steadier but laggier (default: `3.0`).
- `--beta F`: kiosk One-Euro speed coefficient; higher = less lag on fast moves (default: `15.0`).
- `--fast-cursor`: kiosk experimental 120 Hz cursor output thread with smoothing.
- `--record CSV`: kiosk: save raw fingertip positions (for `tools/cursor_bench.py replay`).
- `--fps N`: requested camera FPS (default: `30`).
- `--width N`: requested capture width (default: `640`).
- `--height N`: requested capture height (default: `480`).
- `--ws PORT`: publish gesture events over WebSocket on `127.0.0.1:PORT` (default: off).
- `--ws-landmarks`: include 21 hand landmarks in WebSocket snapshots.
- `--arm`: require open-palm hold to arm; auto-disarm on idle (opt-in).
- `--auto-mode`: auto-switch media/slides from foreground app/window (opt-in).
- `--profiles PATH`: JSON profile rules for `--auto-mode`.

WebSocket protocol: see [`docs/events.md`](docs/events.md).

## Project layout

| Path | Purpose |
|---|---|
| `gesture_hci/geometry.py` | Pure landmark geometry: finger state, gesture classification, swipe, stillness |
| `gesture_hci/controller.py` | Media / slides modes: vote smoothing, hold timing, swipe cooldown, mode switch |
| `gesture_hci/kiosk.py` | Kiosk cursor: One-Euro smoothing, pinch-to-click, aim freeze |
| `gesture_hci/cursor.py` | Cursor output smoother: turns 30 Hz targets into a continuous high-rate path |
| `gesture_hci/output.py` | 120 Hz cursor output thread (hardware injected, so testable) |
| `gesture_hci/arming.py` | Arm/disarm gate (opt-in `--arm`) |
| `gesture_hci/events.py` | Pure WebSocket snapshot builder |
| `gesture_hci/server.py` | WebSocket server for event snapshots/commands |
| `gesture_hci/profiles.py` | Auto-mode profile rules and mode switcher |
| `gesture_hci/foreground.py` | Foreground window lookup (Windows) |
| `gesture_hci/app.py` | Webcam loop, MediaPipe tracking, overlay, CLI |
| `gesture_control.py` | Backwards-compatible entry point (`python gesture_control.py ...`) |
| `kiosk.html` | Touchless ordering kiosk demo page |
| `ui/` | Electron pill/dashboard UI |
| `docs/events.md` | WebSocket event/command protocol |
| `setup.ps1` | Windows one-time setup script |
| `start.ps1` | Windows launcher (engine + UI) |
| `tests/` | Unit tests on synthetic hand landmarks (no camera needed) |
| `tools/cursor_bench.py` | Cursor smoothness numbers: jitter, lag, overshoot, stair-stepping (`sim` needs no camera) |
| `tools/evaluate_accuracy.py` | Record labelled gestures from your webcam and report accuracy |
| `tools/ws_mock.py` | Mock WebSocket event publisher (no camera needed) |
| `.github/workflows/tests.yml` | Runs the tests on every push |

## Testing

Python tests (no camera/OpenCV/MediaPipe/PyAutoGUI required):

```bash
pip install pytest websockets==15.0.1
python -m pytest -q
```

UI tests:

```bash
cd ui
npm test
```

## Measuring accuracy

```bash
python tools/evaluate_accuracy.py collect --out data.csv --seconds 8   # hold each gesture when prompted
python tools/evaluate_accuracy.py report --csv data.csv                # confusion matrix, precision, recall
```

Collect data from several people and lighting conditions before quoting a number.

## Troubleshooting

- Camera does not open: try `--cam 1` (or another index).
- Dim room / low FPS: improve lighting; the HUD shows FPS/latency.
- Python version error installing deps: use Python 3.11 exactly.
- `ELECTRON_RUN_AS_NODE` set: remove it in PowerShell before starting UI: `Remove-Item Env:ELECTRON_RUN_AS_NODE`
- Pill does not turn green: engine is not running or port `8765` is busy (check `--ws` port / dashboard port).
- PowerShell script blocked: run `Set-ExecutionPolicy -Scope Process Bypass` in the current window.

## Limitations

- Windows-only for the pill/auto-mode/launchers (core engine modules are Python; foreground detection is Windows-specific).
- One hand at a time.
- Tracking gets worse in poor light, with cluttered backgrounds, or when a finger points straight at the camera.
- Gesture recognition is rule-based; a trained classifier is a possible extension.
- Accuracy has not been formally measured yet; `tools/evaluate_accuracy.py` is provided to do it.

## Tech

Python, OpenCV, MediaPipe Hands, PyAutoGUI, Electron/Node.js, HTML/JavaScript
