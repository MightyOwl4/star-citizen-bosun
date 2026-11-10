"""JSON schemas for schema-constrained decoding (ollama ``format`` /
OpenAI ``response_format``). The material field is an ENUM of the
current vocabulary plus UNKNOWN, so a name outside the vocabulary
cannot be emitted at all: panel furniture that OCR would fuzz onto a
commodity simply has no row. Quality stays a free integer — tiers are
never the whole story and snapping lives in validation."""

from __future__ import annotations

from bosun.vocab import Vocab

UNKNOWN = "UNKNOWN"


def _int_or_null() -> dict:
    return {"type": ["integer", "null"]}


def refinery_schema(vocab: Vocab) -> dict:
    names = sorted(vocab.materials.keys())
    return {
        "type": "object",
        "properties": {
            "station": {"type": ["string", "null"]},
            "panels": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "order_number": _int_or_null(),
                        "completed": {"type": "boolean"},
                        "rows": {
                            "type": "array",
                            "items": {
                                "type": "object",
                                "properties": {
                                    "material": {"type": "string", "enum": [*names, UNKNOWN]},
                                    "quality": _int_or_null(),
                                    "yield": _int_or_null(),
                                    "todo": _int_or_null(),
                                    "done": _int_or_null(),
                                },
                                "required": ["material", "quality", "yield", "todo", "done"],
                            },
                        },
                        "total_yield_cscu": {"type": ["number", "null"]},
                        "time_remaining": {"type": ["string", "null"]},
                    },
                    "required": ["order_number", "completed", "rows",
                                 "total_yield_cscu", "time_remaining"],
                },
            },
        },
        "required": ["station", "panels"],
    }


def digits_schema() -> dict:
    return {
        "type": "object",
        "properties": {"digits": {"type": "string", "pattern": "^[0-9]*$"}},
        "required": ["digits"],
    }


def response_format(schema: dict, name: str) -> dict:
    """OpenAI-style wrapper understood by ollama and llama.cpp-server."""
    return {
        "type": "json_schema",
        "json_schema": {"name": name, "schema": schema, "strict": True},
    }


def row_numbers_schema() -> dict:
    """A zoomed strip of one table row: the numbers, left to right.
    Used to split a fused OCR cell when the helper's own read did not
    produce the row (so the digit-concatenation check has nothing to
    pair with)."""
    return {
        "type": "object",
        "properties": {
            "numbers": {"type": "array", "items": {"type": "string", "pattern": "^[0-9]+$"}}
        },
        "required": ["numbers"],
    }
