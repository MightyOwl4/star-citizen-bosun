import numpy as np

from bosun.failure import OUT_OF_MEMORY, failure_text


def test_a_read_that_ran_out_of_memory_says_so_in_one_notification() -> None:
    from numpy._core._exceptions import _ArrayMemoryError as numpy_error
    exc = numpy_error((832, 1984, 3), np.dtype("float32"))
    assert "Unable to allocate" in str(exc)  # what the player used to be shown, cut off
    assert failure_text(exc) == failure_text(MemoryError()) == OUT_OF_MEMORY
    assert len(OUT_OF_MEMORY) <= 120  # a notification shows this much


def test_any_other_failure_keeps_its_own_words_cut_to_the_limit() -> None:
    assert failure_text(ValueError("no tooltip found")) == "no tooltip found"
    assert failure_text(RuntimeError("x" * 500), limit=120) == "x" * 120
