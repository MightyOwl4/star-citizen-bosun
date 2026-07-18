import json

import numpy as np

from bosun.config import Provider
from bosun.extract.validate import validate_screen
from bosun.extract.vision_api import VisionApiExtractor

STILERON = "8cd317a3-df9b-4315-8ac3-0f1fca42dfd4"
RUIN = "1c585a2e-73c4-4bc5-8922-e0b434b8c8ea"

PROVIDER_JSON = {
    "station": "Ruin Station",
    "panels": [
        {
            "order_number": 1,
            "rows": [
                {"material": "STILERON", "quality": 330, "yield": 1652,
                 "todo": 1439, "done": 213},
            ],
            "total_yield_cscu": 213.59,
            "time_remaining": "11h 29m",
        }
    ],
}


class FakeResponse:
    def __init__(self, payload):
        self._payload = payload

    def raise_for_status(self):
        pass

    def json(self):
        return self._payload


class FakeAnthropicClient:
    def __init__(self):
        self.requests = []

    def post(self, url, **kwargs):
        self.requests.append((url, kwargs))
        return FakeResponse(
            {"content": [{"type": "text", "text": json.dumps(PROVIDER_JSON)}]}
        )


def test_vision_extractor_end_to_end(vocab):
    provider = Provider(id="claude", kind="anthropic", model="claude-fable-5", api_key="k")
    extractor = VisionApiExtractor(provider, client=FakeAnthropicClient())
    img = np.zeros((10, 10, 3), dtype=np.uint8)
    screen = extractor.extract(img)
    assert screen.extractor == "claude"
    # the SAME validation layer runs on API output as on OCR output
    validate_screen(screen, vocab)
    assert screen.station.value == RUIN
    row = screen.panels[0].rows[0]
    assert row.material.value == STILERON
    assert row.quality.value == 330
    assert (row.yield_cscu.value, row.todo_cscu.value, row.done_cscu.value) == (
        1652, 1439, 213,
    )
    assert screen.panels[0].time_remaining_s.value == 11 * 3600 + 29 * 60
