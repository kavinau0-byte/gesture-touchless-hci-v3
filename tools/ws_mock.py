"""Publish fake gesture events over WebSocket (no camera needed)."""
import argparse
import math
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from gesture_hci.events import GESTURE_LABELS, build_snapshot
from gesture_hci.server import EventServer


GESTURES = ["OPEN_PALM", "POINT", "THUMB_UP", "PEACE", "FIST", "SWIPE_RIGHT", "SWIPE_LEFT"]


def parse_args(argv=None):
    ap = argparse.ArgumentParser(description="Mock WebSocket gesture event publisher")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--mode", choices=["media", "slides", "kiosk"], default="kiosk")
    return ap.parse_args(argv)


def main(argv=None):
    args = parse_args(argv)
    server = EventServer(host="127.0.0.1", port=args.port)
    server.start()
    print(f"Mock WS: ws://127.0.0.1:{args.port}")
    t0 = time.perf_counter()
    i = 0
    armed = False
    arm_progress = 0.0
    try:
        while True:
            now = time.perf_counter()
            t = now - t0
            for cmd in server.poll_commands():
                if cmd.get("cmd") == "set_armed":
                    armed = bool(cmd.get("value"))
                    arm_progress = 0.0
            gesture = GESTURES[i % len(GESTURES)]
            pinch = max(0.0, min(1.0, 0.5 + 0.5 * math.sin(t * 1.5))) if args.mode == "kiosk" else None
            cursor = (0.5 + 0.35 * math.cos(t), 0.5 + 0.35 * math.sin(t * 0.8))
            action = "Play / Pause" if i % 90 == 0 and armed else None
            action_t = now if action else None
            if not armed:
                arm_progress = min(1.0, arm_progress + 1 / 90)
                gesture = "OPEN_PALM"
                action = None
                action_t = None
                if arm_progress >= 1.0:
                    armed = True
                    arm_progress = 0.0
            server.publish(build_snapshot(
                t=now,
                mode=args.mode,
                hand=True,
                gesture=gesture,
                pinch=pinch,
                cursor=cursor,
                fps=30.0,
                action=action,
                action_t=action_time,
                armed=armed,
                hold=(arm_progress if not armed else None),
                app="mock.exe",
                app_provided=True,
            ))
            if i % 30 == 0:
                print(f"gesture={gesture} armed={armed} hold={arm_progress:.2f}")
            i += 1
            time.sleep(1 / 30)
    except KeyboardInterrupt:
        pass
    finally:
        server.stop()


if __name__ == "__main__":
    main()
