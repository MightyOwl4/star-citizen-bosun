# All targets run in the tools container except `dev` (GUI needs the host).
.PHONY: sync test lint dev build clean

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

# PyInstaller must run on Windows to produce a Windows exe — host-run,
# wired up when packaging becomes a feature (starfield-tool's build.sh
# is the template: version stamping + asset bundling).
build:
	@echo "Packaging not wired up yet (host-run PyInstaller; see README)" && exit 1

clean:
	rm -rf build/ dist/
