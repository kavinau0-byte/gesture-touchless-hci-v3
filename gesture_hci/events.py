"""Pure event snapshot builder (no cv2/mediapipe/pyautogui/websockets/asyncio)."""

GESTURE_LABELS = (
    "OPEN_PALM",
    "FIST",
    "THUMB_UP",
    "THUMB_DOWN",
    "PEACE",
    "POINT",
    "NONE",
    "SWIPE_RIGHT",
    "SWIPE_LEFT",
    "REST",
    "MOVE",
    "PINCH",
)


def build_snapshot(
    *,
    t,
    mode,
    hand,
    gesture,
    pinch=None,
    cursor=None,
    fps,
    action=None,
    action_t=None,
    landmarks=None,
    include_landmarks=False,
    armed=True,
    hold=None,
    app=None,
    app_provided=False,
):
    snap = {
        "v": 1,
        "t": float(t),
        "mode": mode,
        "armed": bool(armed),
        "hand": bool(hand),
        "gesture": None if gesture is None else str(gesture),
        "hold": None if hold is None else float(hold),
        "pinch": None if pinch is None else float(pinch),
        "cursor": None if cursor is None else [float(cursor[0]), float(cursor[1])],
        "fps": float(fps),
        "action": None if action is None else str(action),
        "action_t": None if action_t is None else float(action_t),
    }
    if include_landmarks:
        snap["landmarks"] = [] if landmarks is None else [[float(p[0]), float(p[1]), float(p[2])] for p in landmarks]
    if app_provided or app is not None:
        snap["app"] = None if app is None else str(app)
    return snap
