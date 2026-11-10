"""Session gate: probe the endpoint ONCE, decide for the session.

Memory is decided at game launch, not per capture (research doc,
Hardware & coexistence): either the model fits beside the game or it
does not, and a per-capture load would only add nondeterminism and a
hitch. So the helper is enabled or disabled here, kept resident by the
server's keep-alive, and never re-evaluated mid-session except by the
user pressing Retry."""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum

from bosun.config import Config
from bosun.extract.helper.client import HelperClient
from bosun.extract.helper.reader import HelperReader
from bosun.vocab import Vocab

SLOW_MS = 20_000  # a warm-up this slow smells like the driver paging VRAM to RAM
CTX_PLENTY = 16_384  # above this the KV cache is VRAM the game could have had


class HelperState(StrEnum):
    OFF = "off"  # disabled in config, or a replace-mode provider is selected
    PROBING = "probing"
    READY = "ready"
    SLOW = "slow"  # enabled, but the status line says to look at VRAM
    UNREACHABLE = "unreachable"


@dataclass(frozen=True)
class HelperStatus:
    state: HelperState
    model: str = ""
    endpoint: str = ""
    latency_ms: int = 0
    reason: str = ""
    vram_gb: float = 0.0  # from ollama /api/ps when available
    ctx: int = 0

    @property
    def engaged(self) -> bool:
        return self.state in (HelperState.READY, HelperState.SLOW)

    def line(self) -> str:
        """The main-window status line."""
        if self.state is HelperState.OFF:
            return f"vision helper: off ({self.reason})" if self.reason else "vision helper: off"
        if self.state is HelperState.PROBING:
            return f"vision helper: probing {self.endpoint}…"
        if self.state is HelperState.UNREACHABLE:
            return f"vision helper: off — {self.reason}"
        secs = self.latency_ms / 1000
        base = f"vision helper: {self.model} @ {self.endpoint} · ready ({secs:.1f} s warm-up)"
        if self.vram_gb:
            base += f" · {self.vram_gb:.1f} GB resident"
            if self.ctx:
                base += f", ctx {self.ctx // 1024}k"
            if self.ctx > CTX_PLENTY:
                base += " (OLLAMA_CONTEXT_LENGTH=8192 would halve it)"
        if self.state is HelperState.SLOW:
            return base + " — SLOW: is the GPU paging? check VRAM / sysmem fallback"
        return base


def start_helper(
    config: Config, vocab: Vocab, client_factory=HelperClient
) -> tuple[HelperReader | None, HelperStatus]:
    """Blocking probe; call it from a worker thread at startup."""
    h = config.helper
    if config.extractor != "local-ocr":
        return None, HelperStatus(HelperState.OFF, reason=f"extractor is {config.extractor}")
    if not h.enabled:
        return None, HelperStatus(HelperState.OFF, reason="disabled in config")
    client = client_factory(h.base_url, h.model, h.timeout_s)
    res = client.probe()
    endpoint = getattr(client, "base_url", h.base_url)  # as normalized by the client
    if not res.ok:
        return None, HelperStatus(HelperState.UNREACHABLE, h.model, endpoint, 0, res.reason)
    state = HelperState.SLOW if res.latency_ms >= SLOW_MS else HelperState.READY
    status = HelperStatus(state, h.model, endpoint, res.latency_ms,
                          vram_gb=res.vram_gb, ctx=res.ctx)
    return HelperReader(client, vocab), status
