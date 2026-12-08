from gesture_hci.app import parse_args


def test_parse_args_camera_defaults():
    args = parse_args([])
    assert args.fps == 30
    assert args.width == 640
    assert args.height == 480
    assert args.ws is None
    assert args.ws_landmarks is False
    assert args.arm is False
    assert args.auto_mode is False
    assert args.profiles is None


def test_parse_args_camera_overrides():
    args = parse_args(["--fps", "60", "--width", "1280", "--height", "720"])
    assert args.fps == 60
    assert args.width == 1280
    assert args.height == 720


def test_parse_args_ws_flags():
    args = parse_args(["--ws", "8765", "--ws-landmarks"])
    assert args.ws == 8765
    assert args.ws_landmarks is True
