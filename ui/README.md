# Gesture Touchless HCI — UI Shell

Floating, non-focus-stealing Electron HUD pill that displays live hand-tracking state, active mode, recognized gesture, and fired actions from the Python engine over WebSocket.

## Running with the Mock Server

Open two terminals in `ui/`:

1. Install dependencies (once):
   ```bash
   npm install
   ```

2. Terminal 1 — start the 30 Hz mock WebSocket server (default `ws://127.0.0.1:8765`):
   ```bash
   npm run mock
   ```
   Optional custom port:
   ```bash
   npm run mock -- --port 9000
   ```

3. Terminal 2 — launch the Electron pill:
   ```bash
   npm start
   ```
   To point the UI at a custom WebSocket URL, pass `--ws-url` or set `GHCI_WS_URL`:
   ```bash
   npm start -- --ws-url ws://127.0.0.1:9000
   ```
   ```powershell
   $env:GHCI_WS_URL="ws://127.0.0.1:9000"; npm start
   ```

## Controls & Tray

- **Drag** anywhere on the pill to reposition it; its last position is saved in Electron `userData` (`pill-position.json`).
- **Power button** on the right side of the pill toggles armed/disarmed by sending `set_armed` over WebSocket (disabled when offline).
- **System tray icon**: click to toggle pill visibility, or open the menu for **Armed** (checkbox synced with the engine), **Open dashboard**, **Show/Hide pill**, and **Quit**. Closing either window hides it without exiting; use **Quit** in the tray menu to exit.

## Dashboard & Engine Control

Open the dashboard from the system tray menu (**Open dashboard**). Settings are saved automatically to `userData/settings.json`.

### Setting Up the Python Engine

Before clicking **Start**, set both path fields in the **Engine Paths** card:

- **Python path**: path to the virtual environment's Python executable (example: `C:\Users\kavin\ghci-engine\venv\Scripts\python.exe`)
- **Engine folder**: path to the engine repository containing `gesture_hci/` (example: `C:\Users\kavin\ghci-engine`)

### Settings Mapping

When **Start** is clicked, the app spawns `<pythonPath> -m gesture_hci` (with `cwd = engineDir`) using these flags:

| Setting | CLI Flag | Description |
| --- | --- | --- |
| Mode (`media` / `slides` / `kiosk`) | `--mode <mode>` | Starting gesture profile |
| Dry run | `--dry` | Included when enabled; logs actions without OS input |
| Arm required | `--arm` | Included when enabled; requires open-palm hold to arm |
| Auto mode | `--auto-mode` | Included when enabled; switches profiles automatically |
| Fast cursor | `--fast-cursor` | Included when enabled; 120 Hz cursor smoothing |
| Click threshold (`0.10–0.60`) | `--click <value>` | Pinch distance ratio below which a click fires |
| Cutoff (`0.5–10.0`) | `--cutoff <value>` | One-Euro filter min cutoff frequency (Hz) |
| Beta (`0–60`) | `--beta <value>` | One-Euro filter speed sensitivity coefficient |
| Camera index (`0–9`) | `--cam <index>` | Webcam device index |
| WebSocket port (`1024–65535`) | `--ws <port>` | Port for engine WebSocket snapshots |

### Pinch Calibration

The **Calibrate pinch** wizard connects to `ws://127.0.0.1:<port>` while the engine is running in **Kiosk** mode (if it isn't, use **Start engine in kiosk mode (dry)** in the dashboard) and reads the `"pinch"` values from snapshots:

1. **Step 1 (3 s):** collects open-hand `"pinch"` baseline samples (ignoring `null`) and computes the median (`open`).
2. **Step 2 (3 s):** collects closed-pinch samples and computes the 90th percentile (`pinchHigh`).
3. Computes `clamp(min(pinchHigh * 1.25, open * 0.5), 0.15, 0.45)` rounded to 2 decimals (requiring at least 20 valid samples per step and `open > pinchHigh`). Click **Apply** to update the **Click threshold** setting.

## Look and feel

Both the pill and the dashboard share liquid-glass design tokens in `ui/glass.css` (frosted translucent blur, 1 px gradient rim `.glass-rim`, inset top/bottom highlights, mint/teal glow, and spring transitions respecting `prefers-reduced-motion`).

To tweak the active accent colour across both windows, edit `--accent`, `--accent-rgb`, `--accent-glow`, and `--accent-border` in `:root` inside `ui/glass.css`.

## Tests

Run unit tests for calibration and settings validation:

```bash
npm test
```

## Event Protocol

The UI connects via WebSocket (default `ws://127.0.0.1:8765`, auto-reconnecting every 2 s when offline) and expects JSON messages at ~30 Hz:

```json
{
  "v": 1,
  "t": 123.45,
  "mode": "media",
  "armed": true,
  "hand": true,
  "gesture": "open_palm",
  "hold": null,
  "pinch": null,
  "cursor": [0.5, 0.5],
  "fps": 30,
  "action": "play_pause",
  "action_t": 120.1
}
```

- `mode`: `"media"` | `"slides"` | `"kiosk"` (any string is prettified)
- `armed`: `boolean` (defaults to `true` if omitted by older engines). When `false`, the pill enters a dimmed disarmed state (`"Disarmed"` + `"Hold open palm to arm"`).
- `hand`: `boolean` (controls green vs amber status dot when connected and armed)
- `gesture`: `string | null` (underscores converted to spaces and capitalised; `"NONE"` and `"REST"`, case-insensitive, display as `"Hand ready"`)
- `hold`: `number` (`0..1`) | `null` (defaults to `null` if missing). Renders a circular progress ring around the status dot (blue while disarmed, green while armed) with a brief pulse at `1`.
- `action` / `action_t`: when `action_t` changes, a ~600 ms flash displays the prettified `action` name
- Unknown keys are ignored; missing keys and malformed JSON are handled without crashing.

### Client -> Engine Commands

The UI sends JSON commands over the same WebSocket connection:

```json
{"cmd": "set_armed", "value": true}
```

- `value`: `boolean` (`true` to arm, `false` to disarm). Ignored when the socket is closed.
