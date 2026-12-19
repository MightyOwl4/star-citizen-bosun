"""What a failed read says to the player — short enough for a Windows
notification, which cuts a long line off.

A read that fails for want of memory used to show numpy's own sentence
("Unable to allocate 18.9 MiB for an array with shape…"), cut in the
middle (owner's field report, 2026-12-19: the game held 47 GB, Windows
had none left to give, and the game crashed a moment later). That is
not Bosun's fault to explain in numpy's words: it is said plainly.
"""

from __future__ import annotations

OUT_OF_MEMORY = ("Windows is out of memory, so the scan could not be read. "
                 "Free some memory and scan again.")


def failure_text(exc: BaseException, limit: int = 200) -> str:
    """The line for the notification and the scan log."""
    if isinstance(exc, MemoryError):  # numpy's allocation error is one
        return OUT_OF_MEMORY
    return str(exc)[:limit]
