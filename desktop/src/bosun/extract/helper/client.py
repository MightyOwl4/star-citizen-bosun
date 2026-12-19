"""Transport to the user-run endpoint: one image + one prompt in,
text out, plus the session probe. httpx client injectable for tests."""

from __future__ import annotations

import base64
import time
from dataclasses import dataclass

import cv2
import numpy as np

from bosun.extract.vision_api import openai_chat_image

SEED = 7
MAX_WIDTH = 3840  # native 4K goes through untouched: T0 measured 1920 px losing rows
#                  (duplicate-material rows collapse) where 4K read 7/7; ~4.3k image tokens
PROBE_TIMEOUT_S = 3.0


@dataclass(frozen=True)
class ProbeResult:
    ok: bool
    reason: str = ""  # human-readable when not ok, or a note when ok
    model_present: bool = False
    latency_ms: int = 0  # warm-up completion round trip
    vram_gb: float = 0.0  # resident size the server reports (ollama /api/ps); 0 = unknown
    ctx: int = 0  # context window the model was loaded with; 0 = unknown


def encode_png_b64(img_bgr: np.ndarray, max_width: int = MAX_WIDTH) -> str:
    if img_bgr.shape[1] > max_width:
        scale = max_width / img_bgr.shape[1]
        img_bgr = cv2.resize(img_bgr, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    ok, png = cv2.imencode(".png", img_bgr)
    if not ok:
        raise RuntimeError("could not encode image")
    return base64.b64encode(png.tobytes()).decode()


LOOPBACK = "127.0.0.1"


def normalize_base_url(url: str) -> str:
    """``localhost`` → ``127.0.0.1``. Windows resolves localhost to ::1
    first and ollama listens on IPv4 only, so every new connection sat
    ~2 s in the IPv6 attempt before falling back — nine connections per
    capture made a 5 s read a 20 s one (first pilot evening)."""
    url = url.rstrip("/")
    for scheme in ("http://", "https://"):
        if url.lower().startswith(scheme + "localhost"):
            rest = url[len(scheme) + len("localhost"):]
            if rest == "" or rest[0] in ":/":
                return scheme + LOOPBACK + rest
    return url


class HelperClient:
    def __init__(self, base_url: str, model: str, timeout_s: float = 30.0, client=None):
        self.base_url = normalize_base_url(base_url)
        self.model = model
        self.timeout_s = timeout_s
        self._client = client  # injected (tests) or created once and kept: one
        #                        connection serves the whole session's requests

    def _http(self):
        if self._client is None:
            import httpx

            # trust_env off: the helper is the player's own endpoint,
            # normally on this machine — a system or environment proxy
            # (HTTP_PROXY, the Windows proxy setting) must never be handed
            # the captures on their way there (F-39, DSK-9)
            self._client = httpx.Client(base_url=self.base_url, timeout=self.timeout_s,
                                        trust_env=False)
        return self._client

    def read_image(
        self,
        img_bgr: np.ndarray,
        prompt: str,
        response_format: dict | None,
        *,
        max_tokens: int = 2048,
        max_width: int = MAX_WIDTH,
    ) -> str:
        b64 = encode_png_b64(img_bgr, max_width)
        return openai_chat_image(
            self._http(), self.model, b64, prompt,
            response_format=response_format, temperature=0.0, seed=SEED,
            max_tokens=max_tokens, timeout=self.timeout_s,
        )

    def list_models(self) -> list[str] | None:
        """Model ids the endpoint serves; None when it cannot be asked.
        ollama answers /api/tags; anything OpenAI-shaped answers
        /v1/models."""
        client = self._http()
        for path, pick in (("/api/tags", _ollama_names), ("/v1/models", _openai_ids)):
            try:
                resp = client.get(path, timeout=PROBE_TIMEOUT_S)
            except Exception:
                continue
            if resp.status_code == 200:
                try:
                    return pick(resp.json())
                except Exception:
                    continue
        return None

    def probe(self) -> ProbeResult:
        """Is anyone there, do they have our model, how fast is a warm
        read? The warm-up also makes the model RESIDENT for the session
        (keep-alive is the server's setting; README says -1)."""
        models = self.list_models()
        if models is None:
            return ProbeResult(False, f"no endpoint at {self.base_url}")
        present = _model_matches(self.model, models)
        if not present:
            return ProbeResult(False, f"model {self.model} not served (have: "
                                      f"{', '.join(models[:4]) or 'none'})", False)
        blank = np.zeros((64, 64, 3), dtype=np.uint8)
        t0 = time.perf_counter()
        try:
            self.read_image(blank, "Reply with the single word OK.", None, max_tokens=8)
        except Exception as e:  # reachable, model listed, but no answer
            return ProbeResult(False, f"warm-up failed: {str(e)[:120]}", True)
        ms = int((time.perf_counter() - t0) * 1000)
        vram_gb, ctx = self.residency()
        return ProbeResult(True, "", True, ms, vram_gb, ctx)

    def residency(self) -> tuple[float, int]:
        """ollama's /api/ps: VRAM our model holds and the context it was
        loaded with (the KV cache scales with it: 32k = 10.3 GB, 8k =
        6.6 GB for qwen3-vl:8b). (0, 0) when the server is not ollama."""
        try:
            resp = self._http().get("/api/ps", timeout=PROBE_TIMEOUT_S)
            if resp.status_code != 200:
                return 0.0, 0
            for m in resp.json().get("models", []):
                name = m.get("name") or m.get("model") or ""
                if _model_matches(self.model, [name]):
                    return (round(float(m.get("size_vram") or 0) / 1e9, 1),
                            int(m.get("context_length") or 0))
        except Exception:
            pass
        return 0.0, 0


def _ollama_names(data: dict) -> list[str]:
    return [m.get("name") or m.get("model") for m in data.get("models", []) if m]


def _openai_ids(data: dict) -> list[str]:
    return [m.get("id") for m in data.get("data", []) if m and m.get("id")]


def _model_matches(wanted: str, served: list[str]) -> bool:
    """ollama lists "qwen3-vl:8b"; a user may configure "qwen3-vl" and
    mean its default tag, or the exact tag."""
    w = wanted.lower()
    for s in served:
        s = (s or "").lower()
        if s == w or s.split(":")[0] == w or (w.endswith(":latest") and s == w[:-7]):
            return True
    return False
