import json

from gesture_hci.events import GESTURE_LABELS, build_snapshot


def test_build_snapshot_keys_types_json_round_trip():
    snap = build_snapshot(
        t=1.5,
        mode="kiosk",
        hand=True,
        gesture="POINT",
        pinch=0.33,
        cursor=(0.4, 0.6),
        fps=29.9,
        action="Click",
        action_t=1.2,
    )
    assert set(snap.keys()) == {"v", "t", "mode", "armed", "hand", "gesture", "hold", "pinch", "cursor", "fps", "action", "action_t"}
    assert snap["v"] == 1
    assert snap["armed"] is True
    assert snap["hold"] is None
    assert snap["cursor"] == [0.4, 0.6]
    assert isinstance(snap["t"], float)
    assert isinstance(snap["fps"], float)
    round_trip = json.loads(json.dumps(snap))
    assert round_trip == snap


def test_build_snapshot_armed_and_hold_args():
    snap = build_snapshot(t=0.0, mode="media", hand=True, gesture="OPEN_PALM", fps=30.0, armed=False, hold=0.5)
    assert snap["armed"] is False
    assert snap["hold"] == 0.5


def test_build_snapshot_landmarks_optional():
    snap = build_snapshot(
        t=0.0,
        mode="media",
        hand=False,
        gesture=None,
        fps=0.0,
        landmarks=[(0.1, 0.2, 0.3)] * 21,
        include_landmarks=True,
    )
    assert "landmarks" in snap
    assert len(snap["landmarks"]) == 21
    assert snap["landmarks"][0] == [0.1, 0.2, 0.3]

    snap2 = build_snapshot(t=0.0, mode="media", hand=False, gesture=None, fps=0.0, landmarks=[(0, 0, 0)] * 21, include_landmarks=False)
    assert "landmarks" not in snap2


def test_gesture_labels_cover_real_labels():
    for label in ["OPEN_PALM", "FIST", "THUMB_UP", "THUMB_DOWN", "PEACE", "POINT", "NONE", "SWIPE_RIGHT", "SWIPE_LEFT", "REST", "MOVE", "PINCH"]:
        assert label in GESTURE_LABELS

def test_build_snapshot_app_key_optional():
    snap = build_snapshot(t=0.0, mode="media", hand=False, gesture=None, fps=0.0)
    assert "app" not in snap
    snap2 = build_snapshot(t=0.0, mode="media", hand=False, gesture=None, fps=0.0, app="powerpnt.exe", app_provided=True)
    assert snap2["app"] == "powerpnt.exe"
    snap3 = build_snapshot(t=0.0, mode="media", hand=False, gesture=None, fps=0.0, app=None, app_provided=True)
    assert snap3["app"] is None
