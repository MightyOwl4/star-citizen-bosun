---
title: "Helper model"
description: "Which model the vision helper runs."
sidebar:
  order: 12
---

Which model the vision helper runs.

## What it does

Bosun asks the [helper endpoint](/reference/desktop/settings/helper-endpoint/) for a model by this name. It must be the exact name under which that server lists the model. Bosun does not download or start a model by itself; the model is yours to choose and run.

## Default

`qwen3-vl:8b-instruct`.

## Where to find it

Settings window, tab **Scanning**, group **Vision helper**, field **Model name**.

## When to change it

Change it when you run another model, for example the lighter `qwen3-vl:4b-instruct` on a card with less video memory. Fetch the model first (`ollama pull qwen3-vl:4b-instruct`), then write the same name here.

Take a name ending in `-instruct`. The plain `qwen3-vl:8b` is a "thinking" model: it is several times slower and reads these screens worse.

The field cannot be left empty. The change takes effect when Bosun starts again. The "vision helper:" line of the main window then shows the model in use, or says why the helper is off.

## Related guides

- [Vision helper](/reference/desktop/settings/vision-helper/), for the set-up and the memory each model needs
