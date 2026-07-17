"""Bosun — Star Citizen player companion; Windows automation/capture app.

Pipeline: capture → detect → ocr → confirm (ui) → ledger → sync/uex.
Hard rules (repo-root CLAUDE.md): no memory reading, no injection, no
game-file modification, no input automation. Capture is hotkey-triggered
and external; OCR runs on CPU in short low-priority bursts.
"""

__version__ = "0.0.1"
