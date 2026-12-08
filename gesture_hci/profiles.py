"""Pure context/profile resolution (no cv2/mediapipe/pyautogui/websockets/asyncio)."""
import json

DEFAULT_RULES = {
    "slides": {
        "processes": ["powerpnt.exe", "soffice.bin", "soffice.exe"],
        "title_keywords": ["powerpoint", "google slides", "impress"],
    },
    "media": {
        "processes": ["spotify.exe", "vlc.exe", "wmplayer.exe"],
        "title_keywords": ["youtube", "netflix", "spotify", "vlc", "prime video"],
    },
}


def load_rules(path):
    try:
        with open(path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        if not isinstance(data, dict):
            return DEFAULT_RULES
        rules = {}
        for mode, rule in data.items():
            if not isinstance(rule, dict):
                return DEFAULT_RULES
            procs = rule.get("processes", [])
            titles = rule.get("title_keywords", [])
            if not isinstance(procs, list) or not isinstance(titles, list):
                return DEFAULT_RULES
            rules[mode] = {
                "processes": [str(x) for x in procs],
                "title_keywords": [str(x) for x in titles],
            }
        return rules or DEFAULT_RULES
    except Exception:
        return DEFAULT_RULES


def resolve_mode(process, title, rules=None):
    rules = DEFAULT_RULES if rules is None else rules
    proc = (process or "").lower()
    tit = (title or "").lower()
    for mode, rule in rules.items():
        for p in rule.get("processes", []):
            if proc == str(p).lower():
                return mode
    for mode, rule in rules.items():
        for kw in rule.get("title_keywords", []):
            if str(kw).lower() in tit:
                return mode
    return None


class ModeSwitcher:
    def __init__(self, stable_for=1.5):
        self.stable_for = stable_for
        self._candidate = None
        self._candidate_since = None
        self._manual_until = -1e9

    def note_manual(self, now):
        self._manual_until = now + 30.0
        self._candidate = None
        self._candidate_since = None

    def feed(self, now, current_mode, resolved_mode):
        if now < self._manual_until:
            self._candidate = None
            self._candidate_since = None
            return None
        if resolved_mode is None or resolved_mode == current_mode:
            self._candidate = None
            self._candidate_since = None
            return None
        if resolved_mode != self._candidate:
            self._candidate = resolved_mode
            self._candidate_since = now
            return None
        if self.stable_for <= 0:
            self._candidate = None
            self._candidate_since = None
            return resolved_mode
        if self._candidate_since is not None and (now - self._candidate_since) >= self.stable_for:
            self._candidate = None
            self._candidate_since = None
            return resolved_mode
        return None
