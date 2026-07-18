"""Screen extraction — pluggable backends behind one contract.

The scanning step (image -> structured refinery screen) is a swappable
backend: the default local OCR pipeline (free, offline) or a vision-LLM
API with a user-supplied token. Domain validation (tier snapping,
arithmetic, vocabulary matching) runs on EVERY backend's output — it
corrects LLM hallucinations exactly like OCR misreads.
"""
