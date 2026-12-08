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
- `armed`: always `true` for now
- `hand`: whether a hand is detected
- `gesture`: gesture label or `null` when no hand
- `hold`: hold progress `0..1` or `null` (always `null` for now)
- `pinch`: pinch ratio (kiosk) or `null`
- `cursor`: normalised fingertip `[x, y]` in `0..1`, or `null`
- `fps`: smoothed processing FPS
- `action`: last fired action display label (e.g. `"Click"`, `"Play / Pause"`) or `null` (not snake_case)
- `action_t`: `time.perf_counter()` timestamp of last action or `null`
- `landmarks`: 21 `[x, y, z]` points; omitted unless `--ws-landmarks`

## Gesture labels (real)

Static/controller labels: `OPEN_PALM`, `FIST`, `THUMB_UP`, `THUMB_DOWN`, `PEACE`, `POINT`, `NONE`, `SWIPE_RIGHT`, `SWIPE_LEFT`.

Kiosk runtime states: `REST`, `MOVE`, `PINCH`.
