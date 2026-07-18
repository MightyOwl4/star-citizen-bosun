"""Vision-LLM extraction backend — the user's own API token, their
choice of provider. Two kinds cover most vendors:

- "anthropic": the Claude Messages API (vision blocks).
- "openai-compatible": /chat/completions with an image_url data URI —
  works for OpenAI and the many services mimicking its schema.

The model returns strict JSON; domain validation downstream corrects
hallucinations exactly like OCR misreads. No boxes → the confirm
dialog highlights by confidence only.
"""

from __future__ import annotations

import base64
import json
import re

import cv2
import numpy as np

from bosun.config import Provider
from bosun.extract.models import (
    Field,
    FieldStatus,
    MaterialRow,
    RefineryScreen,
    WorkOrderPanel,
    missing_field,
)

PROMPT = """You are reading a Star Citizen refinery terminal screenshot.
Extract EXACTLY what is visible into JSON with this shape (no prose):
{"station": "<station name top-left>",
 "panels": [{"order_number": <int>,
   "rows": [{"material": "<NAME>", "quality": <int>, "yield": <int>,
             "todo": <int>, "done": <int>}],
   "total_yield_cscu": <number>, "time_remaining": "<e.g. 11h 29m>"}]}
Rows are the MATERIALS YIELDED (CSCU) table lines. Use null for
unreadable values. Output only the JSON object."""

API_CONF = 0.9  # providers do not report per-field confidence

DEFAULT_BASE_URLS = {
    "anthropic": "https://api.anthropic.com",
    "openai-compatible": "https://api.openai.com",
}


class VisionApiExtractor:
    def __init__(self, provider: Provider, client=None):
        self.name = provider.id
        self._p = provider
        self._client = client  # injectable for tests

    def extract(self, img_bgr: np.ndarray) -> RefineryScreen:
        import httpx

        ok, png = cv2.imencode(".png", img_bgr)
        if not ok:
            raise RuntimeError("could not encode screenshot")
        b64 = base64.b64encode(png.tobytes()).decode()
        base_url = self._p.base_url or DEFAULT_BASE_URLS[self._p.kind]
        client = self._client or httpx.Client(base_url=base_url, timeout=120)
        try:
            if self._p.kind == "anthropic":
                text = self._call_anthropic(client, b64)
            else:
                text = self._call_openai(client, b64)
        finally:
            if self._client is None:
                client.close()
        return _screen_from_json(_extract_json(text), extractor=self.name)

    def _call_anthropic(self, client, b64: str) -> str:
        resp = client.post(
            "/v1/messages",
            headers={"x-api-key": self._p.api_key, "anthropic-version": "2023-06-01"},
            json={
                "model": self._p.model,
                "max_tokens": 2048,
                "messages": [{
                    "role": "user",
                    "content": [
                        {"type": "image", "source": {
                            "type": "base64", "media_type": "image/png", "data": b64}},
                        {"type": "text", "text": PROMPT},
                    ],
                }],
            },
        )
        resp.raise_for_status()
        return "".join(
            b.get("text", "") for b in resp.json().get("content", [])
        )

    def _call_openai(self, client, b64: str) -> str:
        resp = client.post(
            "/v1/chat/completions",
            headers={"authorization": f"Bearer {self._p.api_key}"},
            json={
                "model": self._p.model,
                "messages": [{
                    "role": "user",
                    "content": [
                        {"type": "image_url",
                         "image_url": {"url": f"data:image/png;base64,{b64}"}},
                        {"type": "text", "text": PROMPT},
                    ],
                }],
            },
        )
        resp.raise_for_status()
        return resp.json()["choices"][0]["message"]["content"]


def _extract_json(text: str) -> dict:
    match = re.search(r"\{.*\}", text, re.DOTALL)
    if not match:
        raise ValueError("provider returned no JSON object")
    return json.loads(match.group(0))


def _num_field(value) -> Field[int]:
    if value is None:
        return missing_field("vision-api")
    return Field(int(value), str(value), API_CONF, FieldStatus.LOW_CONF, "vision-api")


def _screen_from_json(data: dict, extractor: str) -> RefineryScreen:
    panels: list[WorkOrderPanel] = []
    for p in data.get("panels", []):
        rows = [
            MaterialRow(
                material=Field(None, str(r.get("material") or ""), API_CONF,
                               FieldStatus.LOW_CONF, "vision-api"),
                quality=_num_field(r.get("quality")),
                yield_cscu=_num_field(r.get("yield")),
                todo_cscu=_num_field(r.get("todo")),
                done_cscu=_num_field(r.get("done")),
            )
            for r in p.get("rows", [])
        ]
        total = p.get("total_yield_cscu")
        panels.append(
            WorkOrderPanel(
                order_no=_num_field(p.get("order_number")),
                rows=rows,
                total_yield_cscu=Field(
                    float(total) if total is not None else None,
                    "" if total is None else str(total),
                    API_CONF,
                    FieldStatus.LOW_CONF if total is not None else FieldStatus.MISSING,
                    "vision-api",
                ),
                time_remaining_s=Field(None, str(p.get("time_remaining") or ""),
                                       API_CONF, FieldStatus.LOW_CONF, "vision-api"),
            )
        )
    return RefineryScreen(
        station=Field(None, str(data.get("station") or ""), API_CONF,
                      FieldStatus.LOW_CONF, "vision-api"),
        panels=panels,
        extractor=extractor,
    )
