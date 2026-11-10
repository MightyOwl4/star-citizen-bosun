"""Session gate (feature 041): probe once, decide for the session,
say why in one line."""

from bosun.config import Config, Helper
from bosun.extract.helper.client import ProbeResult
from bosun.extract.helper.health import HelperState, HelperStatus, start_helper

READY = ProbeResult(True, "", True, 1800)


class FakeClient:
    def __init__(self, base_url, model, timeout_s, result=READY):
        self.base_url, self.model, self.timeout_s = base_url, model, timeout_s
        self._result = result

    def probe(self):
        return self._result


def factory(result):
    return lambda b, m, t: FakeClient(b, m, t, result)


def test_ready(vocab):
    reader, status = start_helper(Config(), vocab, factory(ProbeResult(True, "", True, 1800)))
    assert reader is not None and reader.model == "qwen3-vl:8b-instruct"
    assert status.state is HelperState.READY and status.engaged
    assert "qwen3-vl:8b-instruct @ http://127.0.0.1:11434" in status.line()
    assert "1.8 s" in status.line()
    assert "resident" not in status.line()  # non-ollama servers report nothing


def test_ready_line_reports_residency_and_nags_about_fat_context(vocab):
    _, fat = start_helper(Config(), vocab, factory(ProbeResult(True, "", True, 1800, 10.3, 32768)))
    assert "10.3 GB resident, ctx 32k" in fat.line() and "OLLAMA_CONTEXT_LENGTH=8192" in fat.line()
    _, lean = start_helper(Config(), vocab, factory(ProbeResult(True, "", True, 1800, 6.6, 8192)))
    assert "6.6 GB resident, ctx 8k" in lean.line() and "OLLAMA_CONTEXT_LENGTH" not in lean.line()


def test_slow_is_engaged_but_says_so(vocab):
    reader, status = start_helper(Config(), vocab, factory(ProbeResult(True, "", True, 25_000)))
    assert reader is not None and status.state is HelperState.SLOW and status.engaged
    assert "SLOW" in status.line() and "VRAM" in status.line()


def test_unreachable(vocab):
    reader, status = start_helper(
        Config(), vocab, factory(ProbeResult(False, "no endpoint at http://127.0.0.1:11434"))
    )
    assert reader is None and status.state is HelperState.UNREACHABLE and not status.engaged
    assert status.line() == "vision helper: off — no endpoint at http://127.0.0.1:11434"


def test_disabled_in_config_never_probes(vocab):
    def boom(b, m, t):
        raise AssertionError("must not probe")

    reader, status = start_helper(Config(helper=Helper(enabled=False)), vocab, boom)
    assert reader is None and status.state is HelperState.OFF
    assert status.line() == "vision helper: off (disabled in config)"


def test_replace_mode_provider_turns_helper_off(vocab):
    def boom(b, m, t):
        raise AssertionError("must not probe")

    reader, status = start_helper(Config(extractor="claude"), vocab, boom)
    assert reader is None and status.state is HelperState.OFF
    assert "extractor is claude" in status.line()


def test_probing_line():
    assert HelperStatus(HelperState.PROBING, endpoint="http://x").line().startswith(
        "vision helper: probing http://x"
    )
