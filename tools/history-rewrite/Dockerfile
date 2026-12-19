# The history rewrite's toolbox: git and git-filter-repo, nothing else.
# Runs with no network (see run.sh); the repository it works on is a
# throw-away copy mounted at /work.
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends git \
    && rm -rf /var/lib/apt/lists/* \
    && pip install --no-cache-dir git-filter-repo==2.47.0 \
    && git config --system --add safe.directory '*'
WORKDIR /work
