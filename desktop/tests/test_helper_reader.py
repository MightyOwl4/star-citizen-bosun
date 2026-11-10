"""Vision helper (feature 041): schema from the vocabulary, request
shape (deterministic, schema-constrained), helper provenance on every
field, UNKNOWN handling, zoomed cell re-read."""

import base64
import json

import cv2
import numpy as np

from bosun.extract.helper.client import HelperClient, encode_png_b64
from bosun.extract.helper.prompt import PROMPT_VERSION
from bosun.extract.helper.reader import HelperReader
from bosun.extract.helper.schema import UNKNOWN, refinery_schema
from bosun.extract.models import FieldStatus
from bosun.extract.validate import validate_screen

STILERON = "8cd317a3-df9b-4315-8ac3-0f1fca42dfd4"
RUIN = "1c585a2e-73c4-4bc5-8922-e0b434b8c8ea"

HELPER_JSON = {
    "station": "RUIN STATION",
    "panels": [
        {"order_number": 1, "completed": True,
         "rows": [
             {"material": "STILERON", "quality": 330, "yield": 253, "todo": None, "done": None},
             {"material": "UNKNOWN", "quality": 793, "yield": 54, "todo": None, "done": None},
         ],
         "total_yield_cscu": 636, "time_remaining": None},
        {"order_number": 2, "completed": False,
         "rows": [{"material": "STILERON", "quality": 517, "yield": 217, "todo": 214, "done": 4}],
         "total_yield_cscu": 17.42, "time_remaining": "1h 20m"},
    ],
}


class FakeResponse:
    def __init__(self, payload, status=200):
        self._payload = payload
        self.status_code = status

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(f"HTTP {self.status_code}")

    def json(self):
        return self._payload


class FakeOpenAIClient:
    """Answers chat completions with a canned text; records requests."""

    def __init__(self, text, models=("qwen3-vl:8b", "llama3.2:latest"), ps=None):
        self.text = text
        self.models = list(models)
        self.ps = ps  # ollama /api/ps payload; None = not ollama
        self.posts = []

    def post(self, url, **kwargs):
        self.posts.append((url, kwargs))
        return FakeResponse({"choices": [{"message": {"content": self.text}}]})

    def get(self, url, **kwargs):
        if url == "/api/tags":
            return FakeResponse({"models": [{"name": m} for m in self.models]})
        if url == "/api/ps" and self.ps is not None:
            return FakeResponse({"models": self.ps})
        return FakeResponse({}, 404)

    def close(self):
        pass


def test_schema_enumerates_vocabulary_materials(vocab):
    schema = refinery_schema(vocab)
    enum = schema["properties"]["panels"]["items"]["properties"]["rows"]["items"][
        "properties"]["material"]["enum"]
    assert "STILERON" in enum and "TUNGSTEN" in enum and UNKNOWN in enum
    assert len(enum) == len(vocab.materials) + 1
    quality = schema["properties"]["panels"]["items"]["properties"]["rows"]["items"][
        "properties"]["quality"]
    assert quality == {"type": ["integer", "null"]}  # free integer, no tier enum


def test_read_request_is_deterministic_and_constrained(vocab):
    fake = FakeOpenAIClient(json.dumps(HELPER_JSON))
    reader = HelperReader(HelperClient("http://x", "qwen3-vl:8b", client=fake), vocab)
    img = np.zeros((2160, 3840, 3), dtype=np.uint8)
    screen = reader.read(img)

    url, kwargs = fake.posts[0]
    body = kwargs["json"]
    assert url == "/v1/chat/completions"
    assert body["model"] == "qwen3-vl:8b"
    assert body["temperature"] == 0.0 and body["seed"] == 7
    assert body["response_format"]["type"] == "json_schema"
    assert body["response_format"]["json_schema"]["schema"] == refinery_schema(vocab)
    # a 4K frame goes through at native width (T0: 1920 px loses rows)
    data_url = body["messages"][0]["content"][0]["image_url"]["url"]
    png = base64.b64decode(data_url.split(",", 1)[1])
    decoded = cv2.imdecode(np.frombuffer(png, np.uint8), cv2.IMREAD_COLOR)
    assert decoded.shape[1] == 3840
    assert screen.warnings == [f"helper:qwen3-vl:8b@{PROMPT_VERSION}"]


def test_helper_provenance_and_completed_derivation(vocab):
    fake = FakeOpenAIClient(json.dumps(HELPER_JSON))
    reader = HelperReader(HelperClient("http://x", "qwen3-vl:8b", client=fake), vocab)
    screen = reader.read(np.zeros((10, 10, 3), dtype=np.uint8))
    assert screen.extractor == "helper"
    assert screen.station.source == "helper"
    p1, p2 = screen.panels
    assert p1.completed and not p2.completed
    r = p1.rows[0]
    assert r.material.source == "helper" and r.quality.source == "helper"
    assert (r.quality.value, r.yield_cscu.value) == (330, 253)
    assert (r.todo_cscu.value, r.done_cscu.value) == (0, 253)  # completed: derived
    assert p2.rows[0].todo_cscu.value == 214 and p2.rows[0].done_cscu.value == 4
    assert p2.time_remaining_s.raw == "1h 20m"

    # UNKNOWN is the enum escape hatch: row kept, name blank -> MISSING
    unk = p1.rows[1]
    assert unk.material.raw == ""
    validate_screen(screen, vocab)
    assert unk.material.status is FieldStatus.MISSING
    assert p1.rows[0].material.value == STILERON
    assert screen.station.value == RUIN


def test_reread_cell_crops_zooms_and_returns_digits(vocab):
    fake = FakeOpenAIClient(json.dumps({"digits": "896"}))
    reader = HelperReader(HelperClient("http://x", "qwen3-vl:8b", client=fake), vocab)
    img = np.zeros((100, 200, 3), dtype=np.uint8)
    bbox = ((50.0, 40.0), (90.0, 40.0), (90.0, 52.0), (50.0, 52.0))
    assert reader.reread_cell(img, bbox) == "896"
    body = fake.posts[0][1]["json"]
    data_url = body["messages"][0]["content"][0]["image_url"]["url"]
    png = base64.b64decode(data_url.split(",", 1)[1])
    decoded = cv2.imdecode(np.frombuffer(png, np.uint8), cv2.IMREAD_COLOR)
    # (40 + 2*4 pad) wide × (12 + 8) tall, zoomed ×4
    assert decoded.shape[1] == 48 * 4 and decoded.shape[0] == 20 * 4
    assert body["response_format"]["json_schema"]["name"] == "cell_digits"
    assert body["max_tokens"] == 16


def test_reread_cell_tolerates_plain_text_and_blank(vocab):
    reader = HelperReader(HelperClient("http://x", "m", client=FakeOpenAIClient(" 1 2 3 ")), vocab)
    img = np.zeros((50, 50, 3), dtype=np.uint8)
    bbox = ((10.0, 10.0), (30.0, 10.0), (30.0, 20.0), (10.0, 20.0))
    assert reader.reread_cell(img, bbox) == "123"
    reader = HelperReader(HelperClient("http://x", "m", client=FakeOpenAIClient('{"digits": ""}')),
                          vocab)
    assert reader.reread_cell(img, bbox) is None
    # degenerate box: nothing to crop
    assert reader.reread_cell(img, ((1.0, 1.0), (2.0, 1.0), (2.0, 2.0), (1.0, 2.0))) is None


def test_probe_reports_presence_and_latency():
    fake = FakeOpenAIClient("OK")
    res = HelperClient("http://x", "qwen3-vl:8b", client=fake).probe()
    assert res.ok and res.model_present and res.latency_ms >= 0
    # the warm-up read went out as a tiny image with a tiny budget
    assert fake.posts[0][1]["json"]["max_tokens"] == 8

    res = HelperClient("http://x", "qwen3-vl", client=fake).probe()  # default tag
    assert res.ok

    res = HelperClient("http://x", "minicpm-v", client=fake).probe()
    assert not res.ok and "not served" in res.reason and "qwen3-vl:8b" in res.reason


def test_probe_without_endpoint():
    class Dead:
        def get(self, url, **kw):
            raise ConnectionError("refused")

        def post(self, url, **kw):
            raise AssertionError("must not be called")

        def close(self):
            pass

    res = HelperClient("http://localhost:11434", "qwen3-vl:8b", client=Dead()).probe()
    assert not res.ok and "no endpoint" in res.reason


def test_encode_leaves_small_images_alone():
    small = np.zeros((100, 640, 3), dtype=np.uint8)
    png = base64.b64decode(encode_png_b64(small))
    assert cv2.imdecode(np.frombuffer(png, np.uint8), cv2.IMREAD_COLOR).shape[1] == 640


def test_encode_caps_width_at_native_4k():
    from bosun.extract.helper.client import MAX_WIDTH, encode_png_b64

    wide = np.zeros((100, 5120, 3), dtype=np.uint8)
    png = base64.b64decode(encode_png_b64(wide))
    assert cv2.imdecode(np.frombuffer(png, np.uint8), cv2.IMREAD_COLOR).shape[1] == MAX_WIDTH
    assert MAX_WIDTH == 3840


def test_probe_reports_residency_from_ollama_ps():
    fake = FakeOpenAIClient("OK", ps=[
        {"name": "llama3.2:latest", "size_vram": 2_000_000_000, "context_length": 4096},
        {"name": "qwen3-vl:8b", "size_vram": 6_639_017_000, "context_length": 8192},
    ])
    res = HelperClient("http://x", "qwen3-vl:8b", client=fake).probe()
    assert res.ok and res.vram_gb == 6.6 and res.ctx == 8192


def test_probe_without_ps_reports_unknown_residency():
    res = HelperClient("http://x", "qwen3-vl:8b", client=FakeOpenAIClient("OK")).probe()
    assert res.ok and res.vram_gb == 0.0 and res.ctx == 0


def test_reread_numbers_asks_for_a_digit_list(vocab):
    fake = FakeOpenAIClient(json.dumps({"numbers": ["681", "182", "182", "1"]}))
    reader = HelperReader(HelperClient("http://x", "qwen3-vl:8b", client=fake), vocab)
    img = np.zeros((200, 400, 3), dtype=np.uint8)
    out = reader.reread_numbers(img, ((40.0, 50.0), (300.0, 50.0), (300.0, 70.0), (40.0, 70.0)))
    assert out == ["681", "182", "182", "1"]
    body = fake.posts[-1][1]["json"]
    assert body["response_format"]["json_schema"]["name"] == "row_numbers"
    assert body["max_tokens"] == 48


def test_reread_numbers_returns_none_when_nothing_is_legible(vocab):
    fake = FakeOpenAIClient(json.dumps({"numbers": []}))
    reader = HelperReader(HelperClient("http://x", "qwen3-vl:8b", client=fake), vocab)
    img = np.zeros((200, 400, 3), dtype=np.uint8)
    assert reader.reread_numbers(img, ((0.0, 0.0), (50.0, 0.0), (50.0, 20.0), (0.0, 20.0))) is None


def test_localhost_becomes_loopback_ipv4():
    from bosun.extract.helper.client import normalize_base_url

    assert normalize_base_url("http://localhost:11434") == "http://127.0.0.1:11434"
    assert normalize_base_url("http://localhost:11434/") == "http://127.0.0.1:11434"
    assert normalize_base_url("HTTP://LOCALHOST/v1") == "http://127.0.0.1/v1"  # scheme lowercased
    assert normalize_base_url("http://localhost.lan:11434") == "http://localhost.lan:11434"
    assert normalize_base_url("http://host.docker.internal:11434") == "http://host.docker.internal:11434"
    assert HelperClient("http://localhost:11434", "m").base_url == "http://127.0.0.1:11434"


def test_client_keeps_one_connection_for_the_session():
    fake = FakeOpenAIClient("OK")
    client = HelperClient("http://x", "qwen3-vl:8b", client=fake)
    assert client._http() is fake and client._http() is fake
