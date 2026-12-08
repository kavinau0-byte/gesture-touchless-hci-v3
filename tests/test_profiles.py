import json

from gesture_hci.profiles import DEFAULT_RULES, ModeSwitcher, load_rules, resolve_mode


def test_process_match_priority_and_case_insensitive():
    rules = DEFAULT_RULES
    assert resolve_mode("POWERPNT.EXE", "Some Title", rules) == "slides"
    assert resolve_mode("spotify.exe", "something else", rules) == "media"
    # process should win over conflicting title
    assert resolve_mode("POWERPNT.EXE", "youtube - lecture", rules) == "slides"


def test_title_match_case_insensitive():
    assert resolve_mode(None, "Watching YouTube", DEFAULT_RULES) == "media"
    assert resolve_mode(None, "My Google Slides deck", DEFAULT_RULES) == "slides"
    assert resolve_mode(None, "nothing", DEFAULT_RULES) is None


def test_hysteresis_requires_stable_time():
    s = ModeSwitcher(stable_for=1.5)
    assert s.feed(0.0, "media", "slides") is None
    assert s.feed(1.0, "media", "slides") is None
    assert s.feed(1.5, "media", "slides") == "slides"


def test_unknown_or_same_keeps_mode():
    s = ModeSwitcher(stable_for=0.0)
    assert s.feed(0.0, "media", None) is None
    assert s.feed(1.0, "media", "media") is None


def test_flicker_resets_candidate():
    s = ModeSwitcher(stable_for=1.5)
    assert s.feed(0.0, "media", "slides") is None
    assert s.feed(1.0, "media", "slides") is None
    assert s.feed(1.1, "media", "media") is None  # flicker back
    assert s.feed(2.0, "media", "slides") is None  # restarted
    assert s.feed(3.5, "media", "slides") == "slides"


def test_manual_suppression_for_30s():
    s = ModeSwitcher(stable_for=1.5)
    s.note_manual(10.0)
    assert s.feed(20.0, "media", "slides") is None
    assert s.feed(39.9, "media", "slides") is None
    assert s.feed(40.0, "media", "slides") is None
    assert s.feed(41.5, "media", "slides") == "slides"


def test_load_rules_bad_json_fallback(tmp_path):
    p = tmp_path / "bad.json"
    p.write_text("{not json")
    assert load_rules(str(p)) == DEFAULT_RULES
    missing = tmp_path / "missing.json"
    assert load_rules(str(missing)) == DEFAULT_RULES
    p2 = tmp_path / "good.json"
    p2.write_text(json.dumps({"media": {"processes": ["foo.exe"], "title_keywords": ["bar"]}}))
    rules = load_rules(str(p2))
    assert resolve_mode("foo.exe", "", rules) == "media"
    assert resolve_mode(None, "bar", rules) == "media"
