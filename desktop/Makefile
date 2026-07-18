# All targets run in the tools container except `dev` and `build-win`
# (GUI and Windows packaging need the host).
.PHONY: sync test lint dev build-win clean

sync:
	docker compose run --rm tools uv sync

test:
	docker compose run --rm tools uv run pytest -v

lint:
	docker compose run --rm tools uv run ruff check .

# HOST-RUN EXCEPTION (see repo-root CLAUDE.md): the PyQt6 window cannot
# open inside the container. Requires an explicit OK before first use —
# it installs the project deps on the host via uv.
dev:
	uv run python -m bosun

# HOST-RUN EXCEPTION: PyInstaller must run on Windows to produce a
# Windows exe. One-file build with version stamp + bundled assets.
#   make build-win VERSION=0.1.0
build-win:
	./bin/build-win.sh $(VERSION)

clean:
	rm -rf build/ dist/
