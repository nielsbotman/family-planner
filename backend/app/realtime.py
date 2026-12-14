"""WebSocket fan-out: every screen (wall tablet, parents' phones) gets a nudge when data changes.

Messages are small ("this topic changed"); clients re-fetch what they show. Keeping
the payload out of the message avoids two code paths for the same data.
"""
import asyncio
import json

from fastapi import WebSocket


class ConnectionManager:
    def __init__(self) -> None:
        self._connections: set[WebSocket] = set()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self._connections.add(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        self._connections.discard(websocket)

    async def broadcast(self, topic: str) -> None:
        message = json.dumps({"type": "changed", "topic": topic})
        connections = list(self._connections)
        results = await asyncio.gather(*(ws.send_text(message) for ws in connections), return_exceptions=True)
        for ws, result in zip(connections, results):
            if isinstance(result, Exception):
                self.disconnect(ws)


manager = ConnectionManager()
