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
- **System tray icon**: click to toggle visibility, or open the menu for **Armed** (checkbox synced with the engine), **Show/Hide pill**, and **Quit**. Closing the window hides it without exiting; use **Quit** in the tray menu to exit.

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
