from gesture_hci.arming import ArmGate


def test_arms_after_hold():
    g = ArmGate()
    t = 0.0
    for _ in range(60):  # 2.0s at 30fps
        g.update(t, "OPEN_PALM", True)
        t += 1 / 30
    assert g.armed is True
    assert g.latched is True


def test_does_not_arm_on_short_hold():
    g = ArmGate()
    t = 0.0
    for _ in range(30):  # 1.0s
        g.update(t, "OPEN_PALM", True)
        t += 1 / 30
    assert g.armed is False


def test_interruption_resets_progress():
    g = ArmGate()
    t = 0.0
    for _ in range(30):
        g.update(t, "OPEN_PALM", True)
        t += 1 / 30
    assert g.progress > 0
    g.update(t, "FIST", True)
    assert g.progress == 0.0
    t += 1 / 30
    g.update(t, "OPEN_PALM", True)
    assert g.armed is False


def test_idle_disarm_after_timeout():
    g = ArmGate(start_armed=True)
    t = 0.0
    for _ in range(300):  # 10s no hand
        g.update(t, None, False)
        t += 1 / 30
    assert g.armed is False


def test_brief_hand_loss_stays_armed():
    g = ArmGate(start_armed=True)
    t = 0.0
    for _ in range(210):  # 7s
        g.update(t, None, False)
        t += 1 / 30
    assert g.armed is True
    g.update(t, "POINT", True)
    t += 1 / 30
    for _ in range(60):
        g.update(t, "POINT", True)
        t += 1 / 30
    assert g.armed is True


def test_set_armed_both_ways():
    g = ArmGate()
    g.set_armed(True)
    assert g.armed is True and g.latched is False and g.progress == 0.0
    g.set_armed(False)
    assert g.armed is False and g.latched is False


def test_latch_blocks_until_palm_released():
    g = ArmGate()
    t = 0.0
    for _ in range(60):
        g.update(t, "OPEN_PALM", True)
        t += 1 / 30
    assert g.armed is True and g.latched is True
    g.update(t, "OPEN_PALM", True)
    assert g.latched is True
    t += 1 / 30
    g.update(t, "POINT", True)
    assert g.latched is False


def test_progress_values():
    g = ArmGate()
    t = 0.0
    g.update(t, "NONE", True)
    assert g.progress == 0.0
    g.update(t, "OPEN_PALM", True)  # t=0
    for i in range(1, 23):  # up to ~0.73s
        g.update(t + i / 30, "OPEN_PALM", True)
    assert 0.45 < g.progress < 0.6
    g2 = ArmGate(start_armed=True)
    assert g2.progress == 0.0


def test_start_armed_true():
    g = ArmGate(start_armed=True)
    assert g.armed is True
    assert g.latched is False

def test_latch_clears_when_hand_absent():
    g = ArmGate()
    t = 0.0
    for _ in range(60):
        g.update(t, "OPEN_PALM", True)
        t += 1 / 30
    assert g.armed is True and g.latched is True
    g.update(t, None, False)
    assert g.latched is False
    t += 1 / 30
    g.update(t, "OPEN_PALM", True)
    assert g.armed is True
    assert g.latched is False
