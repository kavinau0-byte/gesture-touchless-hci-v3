# WebSocket event stream

Opt-in real-time gesture events for frontends (no camera access needed on the client side).

## Run

Live (camera): 

```bash
python gesture_control.py --mode kiosk --dry --ws 8765
```

Mock (no camera):

```bash
python tools/ws_mock.py --port 8765 --mode kiosk
```

Flags:
- `--ws PORT` (app): bind WebSocket server on `127.0.0.1:PORT` (default: off)
- `--ws-landmarks` (app): include 21 hand landmarks in each snapshot
- `--arm` (app): require open-palm hold to arm; auto-disarm after idle no-hand timeout (default: off)
- `--auto-mode` (app): auto-switch `media`/`slides` from foreground app/window (opt-in; ignored in kiosk)
- `--profiles PATH` (app): JSON rules for `--auto-mode` (falls back to defaults on bad/missing file)
- `--mode` (mock): `media`, `slides`, or `kiosk`

## Message format

One JSON object per snapshot (latest-state broadcast, at most ~30/s).

```json
{
  "v": 1,
  "t": 8123.456,
  "mode": "kiosk",
  "armed": true,
  "hand": true,
  "gesture": "POINT",
  "hold": null,
  "pinch": 0.42,
  "cursor": [0.51, 0.38],
  "fps": 29.8,
  "action": "Click",
  "action_t": 8122.900,
  "landmarks": [[0.50, 0.90, 0.00]]
}
```

Fields:
- `v`: schema version (`1`)
- `t`: `time.perf_counter()` seconds (monotonic, not wall-clock)
- `mode`: `"media" | "slides" | "kiosk"`
- `armed`: real arm state (`true` unless `--arm` is enabled)
- `hand`: whether a hand is detected
- `gesture`: gesture label or `null` when no hand
- `hold`: hold progress `0..1` or `null` (arming progress while disarmed; controller hold progress when armed, when available)
- `pinch`: pinch ratio (kiosk) or `null`
- `cursor`: normalised fingertip `[x, y]` in `0..1`, or `null`
- `fps`: smoothed processing FPS
- `action`: last fired action display label (e.g. `"Click"`, `"Play / Pause"`) or `null` (not snake_case)
- `action_t`: `time.perf_counter()` timestamp of last action or `null`
- `landmarks`: 21 `[x, y, z]` points; omitted unless `--ws-landmarks`
- `app`: foreground process name (lowercase) or `null` when `--auto-mode` is enabled; omitted otherwise

## Gesture labels (real)

Static/controller labels: `OPEN_PALM`, `FIST`, `THUMB_UP`, `THUMB_DOWN`, `PEACE`, `POINT`, `NONE`, `SWIPE_RIGHT`, `SWIPE_LEFT`.

Kiosk runtime states: `REST`, `MOVE`, `PINCH`.

## Commands (client -> server)

Clients may send JSON text commands:

```json
{"cmd":"set_armed","value":true}
```

Malformed JSON and unknown commands are ignored.

## Arming behavior (`--arm`)

- Starts disarmed. Hold `OPEN_PALM` continuously for the arm hold duration to arm.
- After arming, the palm is latched until the hand is lowered or gesture changes away from `OPEN_PALM` (prevents immediate play/pause).
- While armed, no hand for the idle timeout disarms.
- The mock simulates a disarmed->arming (`hold` 0..1)->armed cycle and accepts `set_armed` commands.

## Auto mode (`--auto-mode`, media/slides only)

- Polls foreground window ~2 times/second (not every frame).
- Resolves mode by process name first, then window title keywords (case-insensitive).
- Switch applies only after the same resolved mode is seen continuously for the stability window.
- Unknown foreground keeps current mode. Manual point-hold mode toggle suppresses auto switching for 30s.

