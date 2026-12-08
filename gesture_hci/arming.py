"""Pure arming/disarming gate (no cv2/mediapipe/pyautogui/websockets/asyncio)."""


class ArmGate:
    def __init__(self, arm_hold=1.5, idle_timeout=8.0, start_armed=False):
        self.arm_hold = arm_hold
        self.idle_timeout = idle_timeout
        self.armed = bool(start_armed)
        self.latched = False
        self.progress = 0.0
        self._arm_since = None
        self._no_hand_since = None

    def set_armed(self, value):
        self.armed = bool(value)
        self._arm_since = None
        self._no_hand_since = None
        self.progress = 0.0
        self.latched = False

    def update(self, now, gesture, hand_seen):
        if self.armed:
            self.progress = 0.0
            self._arm_since = None
            if not hand_seen:
                self.latched = False
                if self._no_hand_since is None:
                    self._no_hand_since = now
                elif now - self._no_hand_since >= self.idle_timeout:
                    self.armed = False
                    self.latched = False
                    self._no_hand_since = None
            else:
                self._no_hand_since = None
                if self.latched and gesture != "OPEN_PALM":
                    self.latched = False
            return self.armed

        self._no_hand_since = None
        if hand_seen and gesture == "OPEN_PALM":
            if self._arm_since is None:
                self._arm_since = now
            held = max(0.0, now - self._arm_since)
            self.progress = min(held / self.arm_hold, 1.0) if self.arm_hold > 0 else 1.0
            if held >= self.arm_hold:
                self.armed = True
                self.latched = True
                self.progress = 0.0
                self._arm_since = None
        else:
            self._arm_since = None
            self.progress = 0.0
        return self.armed
