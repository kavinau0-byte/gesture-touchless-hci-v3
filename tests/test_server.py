import asyncio
import json
import socket
import time

from gesture_hci.server import EventServer


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


def test_server_delivers_snapshot_to_client():
    async def run():
        from websockets.asyncio.client import connect
        try:
            from websockets.exceptions import ConnectionClosedOK
        except Exception:
            from websockets import ConnectionClosedOK

        port = free_port()
        server = EventServer(host="127.0.0.1", port=port)
        server.start()
        try:
            async with connect(f"ws://127.0.0.1:{port}") as ws:
                server.publish({"v": 1, "hello": "world"})
                msg = await asyncio.wait_for(ws.recv(), timeout=2.0)
                assert json.loads(msg)["hello"] == "world"
        finally:
            server.stop()
    asyncio.run(run())


def test_server_broadcasts_to_two_clients():
    async def run():
        from websockets.asyncio.client import connect

        port = free_port()
        server = EventServer(host="127.0.0.1", port=port)
        server.start()
        try:
            async with connect(f"ws://127.0.0.1:{port}") as a, connect(f"ws://127.0.0.1:{port}") as b:
                server.publish({"n": 1})
                ma = json.loads(await asyncio.wait_for(a.recv(), timeout=2.0))
                mb = json.loads(await asyncio.wait_for(b.recv(), timeout=2.0))
                assert ma["n"] == 1 and mb["n"] == 1
        finally:
            server.stop()
    asyncio.run(run())


def test_disconnect_does_not_break_publish_and_stop_ends_thread():
    async def run():
        from websockets.asyncio.client import connect

        port = free_port()
        server = EventServer(host="127.0.0.1", port=port)
        server.start()
        try:
            async with connect(f"ws://127.0.0.1:{port}") as ws:
                server.publish({"n": 1})
                await asyncio.wait_for(ws.recv(), timeout=2.0)
            # disconnected client; publish must not raise
            for i in range(5):
                server.publish({"n": i})
                await asyncio.sleep(0.05)
        finally:
            server.stop()
        assert server._thread is None
    asyncio.run(run())
