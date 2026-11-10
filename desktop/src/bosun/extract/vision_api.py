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
        return openai_chat_image(client, self._p.model, b64, PROMPT, api_key=self._p.api_key)


def openai_chat_image(
    client,
    model: str,
    b64_png: str,
    prompt: str,
    *,
    api_key: str = "",
    response_format: dict | None = None,
    temperature: float | None = None,
    seed: int | None = None,
    max_tokens: int | None = None,
    timeout: float | None = None,
) -> str:
    """One image + one prompt over ``/v1/chat/completions`` (OpenAI
    schema; ollama, llama.cpp-server, LM Studio and the hosted
    look-alikes all speak it). Shared by the replace-mode provider
    backend and the parallel vision helper (feature 041)."""
    body: dict = {
        "model": model,
        "messages": [{
            "role": "user",
            "content": [
                {"type": "image_url",
                 "image_url": {"url": f"data:image/png;base64,{b64_png}"}},
                {"type": "text", "text": prompt},
            ],
        }],
    }
    if response_format is not None:
        body["response_format"] = response_format
    if temperature is not None:
        body["temperature"] = temperature
    if seed is not None:
        body["seed"] = seed
    if max_tokens is not None:
        body["max_tokens"] = max_tokens
    kwargs = {"timeout": timeout} if timeout is not None else {}
    resp = client.post(
        "/v1/chat/completions",
        headers={"authorization": f"Bearer {api_key or 'none'}"},
        json=body,
        **kwargs,
    )
    resp.raise_for_status()
    return resp.json()["choices"][0]["message"]["content"]


def _extract_json(text: str) -> dict:
    match = re.search(r"\{.*\}", text, re.DOTALL)
    if not match:
        raise ValueError("provider returned no JSON object")
    return json.loads(match.group(0))


def _num_field(value, source: str = "vision-api") -> Field[int]:
    if value is None or value == "":
        return missing_field(source)
    try:
        return Field(int(value), str(value), API_CONF, FieldStatus.LOW_CONF, source)
    except (TypeError, ValueError):
        return Field(None, str(value), 0.0, FieldStatus.UNMATCHED, source)


def _screen_from_json(data: dict, extractor: str, source: str = "vision-api") -> RefineryScreen:
    """Provider/helper JSON -> RefineryScreen. ``source`` is the
    provenance stamped on every field ("vision-api" for replace-mode
    providers, "helper" for the parallel reader)."""
    panels: list[WorkOrderPanel] = []
    for p in data.get("panels", []):
        completed = bool(p.get("completed", False))
        rows = []
        for r in p.get("rows", []):
            y = _num_field(r.get("yield"), source)
            todo = _num_field(r.get("todo"), source)
            done = _num_field(r.get("done"), source)
            if completed and todo.value is None and done.value is None and y.value is not None:
                # the terminal drops TO DO / DONE on completed orders:
                # the order is done, so todo=0 and done=yield (same
                # derivation as the OCR layout pass)
                todo = Field(0, "0", API_CONF, FieldStatus.OK, "derived")
                done = Field(y.value, y.raw, API_CONF, FieldStatus.LOW_CONF, "derived")
            rows.append(
                MaterialRow(
                    material=Field(None, str(r.get("material") or ""), API_CONF,
                                   FieldStatus.LOW_CONF, source),
                    quality=_num_field(r.get("quality"), source),
                    yield_cscu=y,
                    todo_cscu=todo,
                    done_cscu=done,
                )
            )
        total = p.get("total_yield_cscu")
        try:
            total_value = float(total) if total not in (None, "") else None
        except (TypeError, ValueError):
            total_value = None
        panels.append(
            WorkOrderPanel(
                order_no=_num_field(p.get("order_number"), source),
                rows=rows,
                total_yield_cscu=Field(
                    total_value,
                    "" if total is None else str(total),
                    API_CONF,
                    FieldStatus.LOW_CONF if total_value is not None else FieldStatus.MISSING,
                    source,
                ),
                time_remaining_s=Field(None, str(p.get("time_remaining") or ""),
                                       API_CONF, FieldStatus.LOW_CONF, source),
                completed=completed,
            )
        )
    return RefineryScreen(
        station=Field(None, str(data.get("station") or ""), API_CONF,
                      FieldStatus.LOW_CONF, source),
        panels=panels,
        extractor=extractor,
    )
