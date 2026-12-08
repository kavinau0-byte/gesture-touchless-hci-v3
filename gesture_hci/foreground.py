"""Foreground window lookup (Windows only; no cv2/mediapipe/pyautogui/websockets/asyncio)."""
import os

if os.name == "nt":
    import ctypes
    from ctypes import wintypes
else:
    ctypes = None
    wintypes = None


def get_foreground():
    """Return (process_name_lowercase, window_title) or (None, None) on non-Windows/error."""
    if os.name != "nt":
        return (None, None)
    try:
        user32 = ctypes.windll.user32
        kernel32 = ctypes.windll.kernel32
        hwnd = user32.GetForegroundWindow()
        if not hwnd:
            return (None, None)
        length = user32.GetWindowTextLengthW(hwnd)
        buf = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(hwnd, buf, length + 1)
        title = buf.value or ""
        pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        if not pid.value:
            return (None, title)
        PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
        handle = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid.value)
        if not handle:
            return (None, title)
        try:
            size = wintypes.DWORD(260)
            exe_buf = ctypes.create_unicode_buffer(size.value)
            if hasattr(kernel32, "QueryFullProcessImageNameW"):
                ok = kernel32.QueryFullProcessImageNameW(handle, 0, exe_buf, ctypes.byref(size))
                if ok:
                    name = exe_buf.value.replace("\\", "/").split("/")[-1].lower()
                    return (name or None, title)
            return (None, title)
        finally:
            kernel32.CloseHandle(handle)
    except Exception:
        return (None, None)
