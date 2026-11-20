# Bosun 0.16.3 — Front and centre

*2026-11-20*

## Capture page

- The download button sits right under the pitch, with a one-line
  pointer to the fine print (unsigned build, SmartScreen, SHA-256).
  The long read about the vision helper and the box scan had pushed
  it to the very end of the page. The button at the end stays.
- Install steps for the optional Tesseract second opinion: the UB
  Mannheim installer, the PATH entry it does not add itself, the
  `tesseract --version` check, and a restart of Bosun.
- The fine print names the desktop app's log file
  (`%USERPROFILE%\.bosun\bosun.log`, new in desktop 0.3.2) for when
  nothing appears after "Run anyway".
