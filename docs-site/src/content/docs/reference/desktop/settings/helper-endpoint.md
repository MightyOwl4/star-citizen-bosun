---
title: "Helper endpoint"
description: "Where the vision helper answers."
sidebar:
  order: 11
---

Where the vision helper answers.

## What it does

This is the address at which Bosun looks for the [vision helper](/reference/desktop/settings/vision-helper/). When Bosun starts it asks that address whether a model is there. If one answers, the pictures of each capture are sent to it for a second reading. If nothing answers, Bosun reads on its own and the main window says why the helper is off.

The pictures go to this address and nowhere else. With the default it is a program on your own machine.

## Default

`http://127.0.0.1:11434`, the address ollama uses on your own machine.

## Where to find it

Settings window, tab **Scanning**, group **Vision helper**, field **Endpoint**.

## When to change it

Change it when your model server listens on another port, or when you use a server other than ollama. The address must start with `http://` or `https://`.

Write `127.0.0.1`, not `localhost`. On Windows `localhost` made every connection to ollama wait about two seconds.

The change takes effect when Bosun starts again. After you start the model late, **Retry** on the "vision helper:" line of the main window asks the address again without a restart.

## Related guides

- [Vision helper](/reference/desktop/settings/vision-helper/), for the set-up
- [Troubleshooting](/help/troubleshooting/)
