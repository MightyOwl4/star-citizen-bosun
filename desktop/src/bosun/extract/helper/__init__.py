"""The vision helper (feature 041): a user-run local vision-language
model that reads the same capture IN PARALLEL with local OCR. Never
the only reader of a live capture; its readings are merged with OCR
field by field (merge.py), disagreements are shown, nothing skips the
confirm dialog.

Bosun ships no model. The app detects an OpenAI-compatible endpoint
(ollama first) once per session (health.py) and lights the helper up
when the configured model answers.
"""
