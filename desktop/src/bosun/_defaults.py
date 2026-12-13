"""Build-time server defaults — overwritten by bin/build-win.sh before
PyInstaller runs, from BOSUN_SUPABASE_URL / BOSUN_SUPABASE_KEY in the
build environment (the public catalog URL and anon key, the same pair
the web app ships in every browser).

The checked-in copy is empty: a dev run reads ~/.bosun/config.json.
A release build refuses to ship without them — the first outside user
(2026-11-20) got an exe that exited at once because it had no server
to talk to and no config file naming one.
"""

SUPABASE_URL = ""
SUPABASE_KEY = ""
