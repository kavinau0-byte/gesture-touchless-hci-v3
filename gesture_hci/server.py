"""WebSocket event server (no cv2/mediapipe/pyautogui)."""
import asyncio
import json
import threading
from collections import deque

try:
    from websockets.asyncio.server import serve as _serve
except Exception:  # pragma: no cover - compat for older websockets
    from websockets.server import serve as _serve


class EventServer:
    def __init__(self, host="127.0.0.1", port=8765):
        self.host = host
        self.port = port
        self._lock = threading.Lock()
        self._latest = None
        self._loop = None
        self._thread = None
        self._stop = None
        self._ready = threading.Event()
        self._error = None
        self._cmd_lock = threading.Lock()
        self._commands = deque(maxlen=64)

    def publish(self, snapshot):
        with self._lock:
            self._latest = snapshot

    def poll_commands(self):
        with self._cmd_lock:
            items = list(self._commands)
            self._commands.clear()
        return items

    def start(self):
        if self._thread and self._thread.is_alive():
            return
        self._ready.clear()
        self._error = None
        self._thread = threading.Thread(target=self._run, name="gesture-ws", daemon=True)
        self._thread.start()
        self._ready.wait(timeout=5.0)
        if self._error is not None:
            raise self._error
        if not self._ready.is_set():
            raise RuntimeError("WebSocket server failed to start")

    def stop(self):
        loop = self._loop
        stop = self._stop
        if loop and stop is not None:
            loop.call_soon_threadsafe(stop.set)
        if self._thread:
            self._thread.join(timeout=2.0)
        self._thread = None
        self._loop = None
        self._stop = None

    def _run(self):
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        self._loop = loop
        self._stop = asyncio.Event()
        try:
            loop.run_until_complete(self._serve())
        finally:
            try:
                pending = asyncio.all_tasks(loop)
                for task in pending:
                    task.cancel()
                if pending:
                    loop.run_until_complete(asyncio.gather(*pending, return_exceptions=True))
                loop.run_until_complete(loop.shutdown_asyncgens())
            finally:
                loop.close()

    async def _serve(self):
        clients = set()
        clients_lock = asyncio.Lock()

        async def handler(ws):
            async with clients_lock:
                clients.add(ws)
            try:
                async for msg in ws:
                    if not isinstance(msg, (str, bytes, bytearray)):
                        continue
                    try:
                        data = json.loads(msg)
                    except Exception:
                        continue
                    if isinstance(data, dict) and data.get("cmd") == "set_armed" and "value" in data:
                        with self._cmd_lock:
                            self._commands.append({"cmd": "set_armed", "value": bool(data["value"])})
            except Exception:
                pass
            finally:
                async with clients_lock:
                    clients.discard(ws)

        async def broadcaster():
            last_sent = None
            while not self._stop.is_set():
                with self._lock:
                    snap = self._latest
                if snap is not None and snap is not last_sent:
                    msg = json.dumps(snap, separators=(",", ":"))
                    async with clients_lock:
                        targets = list(clients)
                    if targets:
                        results = await asyncio.gather(*(ws.send(msg) for ws in targets), return_exceptions=True)
                        stale = [ws for ws, r in zip(targets, results) if isinstance(r, Exception)]
                        if stale:
                            async with clients_lock:
                                for ws in stale:
                                    clients.discard(ws)
                            for ws in stale:
                                try:
                                    await ws.close()
                                except Exception:
                                    pass
                    last_sent = snap
                try:
                    await asyncio.wait_for(self._stop.wait(), timeout=1 / 30)
                except asyncio.TimeoutError:
                    pass

        try:
            async with _serve(handler, self.host, self.port):
                self._ready.set()
                await broadcaster()
        except Exception as e:
            self._error = e
            self._ready.set()
            raise
