"""Guards for COMMITMENT.md, section 1 ("The game"): Bosun never reads
the game's memory, never injects into its process, never sends it
input. Checked on the app's own source, as code — comments and
docstrings may name what is forbidden, the code may not use it.

Two more guards of the same section live beside what they guard:
`logbook/test_telemetry_passphrase.py` (only the telemetry stream is
ever asked for; the passphrase is never taken from the game's files).
"""

import ast
from pathlib import Path

import bosun

SRC = Path(bosun.__file__).resolve().parent

# sending keys or clicks, to the game or to anything
INPUT = {
    "SendInput", "keybd_event", "mouse_event",
    "PostMessageW", "PostMessageA", "PostMessage",
    "SendMessageW", "SendMessageA", "SendMessage", "SendMessageTimeoutW",
    "SendNotifyMessageW", "PostThreadMessageW", "BroadcastSystemMessageW",
    "Controller",  # pynput's sender; its Listener (the hotkey) is all Bosun uses
}
# opening another process, reading or writing its memory, running code in it
PROCESS = {
    "OpenProcess", "ReadProcessMemory", "WriteProcessMemory", "NtReadVirtualMemory",
    "NtWriteVirtualMemory", "VirtualAllocEx", "VirtualProtectEx", "CreateRemoteThread",
    "CreateRemoteThreadEx", "NtCreateThreadEx", "QueueUserAPC", "DebugActiveProcess",
    "SetWindowsHookExW", "SetWindowsHookExA", "LoadLibraryExW",
}
# packages whose purpose is one of the two
MODULES = {"pyautogui", "pydirectinput", "pywinauto", "keyboard", "mouse", "pymem", "frida",
           "win32process"}


def _used(tree: ast.AST) -> tuple[set[str], set[str]]:
    """(identifiers and string constants the code uses, modules it imports)
    — docstrings left out."""
    docstrings = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Module | ast.ClassDef | ast.FunctionDef | ast.AsyncFunctionDef):
            first = node.body[0] if node.body else None
            if isinstance(first, ast.Expr) and isinstance(first.value, ast.Constant):
                docstrings.add(id(first.value))
    words: set[str] = set()
    modules: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Name):
            words.add(node.id)
        elif isinstance(node, ast.Attribute):
            words.add(node.attr)
        elif isinstance(node, ast.Constant) and isinstance(node.value, str) \
                and id(node) not in docstrings:
            words.add(node.value)
        elif isinstance(node, ast.Import):
            modules.update(a.name.split(".")[0] for a in node.names)
            words.update(a.name.split(".")[-1] for a in node.names)
        elif isinstance(node, ast.ImportFrom):
            modules.add((node.module or "").split(".")[0])
            words.update(a.name for a in node.names)
    return words, modules


def _all() -> dict[Path, tuple[set[str], set[str]]]:
    return {f: _used(ast.parse(f.read_text(encoding="utf-8"))) for f in SRC.rglob("*.py")}


def test_the_guard_sees_what_it_is_meant_to_see() -> None:
    words, modules = _used(ast.parse(
        '"""SendInput is named here and does not count."""\n'
        "import pyautogui\n"
        "from pynput.keyboard import Controller\n"
        "def f():\n"
        '    """OpenProcess in a docstring."""\n'
        "    ctypes.windll.user32.keybd_event(1, 0, 0, 0)\n"
        '    getattr(k32, "ReadProcessMemory")\n'))
    assert {"Controller", "keybd_event", "ReadProcessMemory"} <= words
    assert "SendInput" not in words and "OpenProcess" not in words
    assert {"pyautogui", "pynput"} <= modules


def test_no_code_sends_input_to_anything() -> None:
    for file, (words, _modules) in _all().items():
        assert not words & INPUT, f"{file}: {sorted(words & INPUT)}"


def test_no_code_opens_another_process_or_touches_its_memory() -> None:
    for file, (words, _modules) in _all().items():
        assert not words & PROCESS, f"{file}: {sorted(words & PROCESS)}"


def test_no_package_for_automation_or_memory_reading_is_imported_or_required() -> None:
    for file, (_words, modules) in _all().items():
        assert not modules & MODULES, f"{file}: {sorted(modules & MODULES)}"
    required = (SRC.parents[1] / "pyproject.toml").read_text(encoding="utf-8").lower()
    for name in MODULES - {"keyboard", "mouse"}:  # too common as plain words
        assert name not in required, name
