"""Live end-to-end read through a REAL vision helper endpoint. Skipped
unless BOSUN_HELPER_URL is set (e.g. http://host.docker.internal:11434
from the dev container). Marked `helper`.

    BOSUN_HELPER_URL=http://host.docker.internal:11434 \\
    BOSUN_HELPER_MODEL=qwen3-vl:8b-instruct uv run pytest -m helper -q
"""

import os
from pathlib import Path

import cv2
import pytest

from bosun.extract.helper.client import HelperClient
from bosun.extract.helper.reader import HelperReader
from bosun.extract.validate import validate_screen

FIXTURE = Path(__file__).parent.parent / "fixtures" / "4.10.2-LIVE" / "refinery"
RUIN = "1c585a2e-73c4-4bc5-8922-e0b434b8c8ea"

pytestmark = pytest.mark.helper


@pytest.fixture
def live_client():
    url = os.environ.get("BOSUN_HELPER_URL")
    if not url:
        pytest.skip("BOSUN_HELPER_URL not set")
    client = HelperClient(url, os.environ.get("BOSUN_HELPER_MODEL", "qwen3-vl:8b-instruct"), 120)
    probe = client.probe()
    if not probe.ok:
        pytest.skip(f"helper not ready: {probe.reason}")
    return client


def test_live_read_native_fixture(vocab, live_client):
    img = cv2.imread(str(FIXTURE / "ruin_2completed_native.png"))
    screen = HelperReader(live_client, vocab).read(img)
    validate_screen(screen, vocab)
    assert screen.station.value == RUIN
    assert len(screen.panels) == 2
    rows = [len(p.rows) for p in screen.panels]
    assert rows == [6, 1], rows
    assert all(r.material.value is not None for p in screen.panels for r in p.rows)
    assert all(p.completed for p in screen.panels)
