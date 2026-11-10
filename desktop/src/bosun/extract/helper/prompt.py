"""Versioned prompts. Bumping PROMPT_VERSION is a changelog event for
capture behavior: every helper reading records model + version, and
replay scores are only comparable within one version."""

PROMPT_VERSION = "041.2"  # .2: one row per printed line, never de-duplicate

READ_PROMPT = """You are reading a Star Citizen refinery terminal screenshot.
Extract EXACTLY what is visible into JSON with this shape (no prose):
{"station": "<station name, top-left under REFINERY SYSTEM>",
 "panels": [{"order_number": <int or null>,
   "completed": <true if the panel title says COMPLETED, else false>,
   "rows": [{"material": "<NAME exactly as printed, upper case>",
             "quality": <int>, "yield": <int>,
             "todo": <int or null>, "done": <int or null>}],
   "total_yield_cscu": <number next to the YIELD label under the table>,
   "time_remaining": "<e.g. 11h 29m, or null>"}]}
Rules:
- Rows are ONLY the lines of the MATERIALS YIELDED (CSCU) table. Never
  include section labels (DETAILS, RESULTS, PROCESSING, YIELD) or the
  WORK ORDER COMPLETE banner as rows.
- COMPLETED panels show only QUALITY and YIELD per row; set todo and
  done to null there. PROCESSING panels show QUALITY, YIELD, TO DO, DONE.
- A SETUP panel (RAW MATERIALS / TO REFINE) is not a work order: skip it.
- One output row per printed table line. The same material often
  appears on several lines with different qualities (STILERON 330 and
  STILERON 681 are two rows): keep every line, never merge or
  de-duplicate rows. Count the lines of each table before answering.
- Panels left to right. Use null for anything unreadable; never guess.
Output only the JSON object."""

CELL_PROMPT = """This crop shows ONE number from a table cell on a dark
terminal screen. Reply with the digits only, nothing else. If no digits
are legible reply with an empty string."""

ROW_PROMPT = """This crop shows ONE row of numbers from a table on a dark
terminal screen, separated by spaces. List the numbers left to right,
exactly as printed, one entry per number. If none are legible reply
with an empty list."""
