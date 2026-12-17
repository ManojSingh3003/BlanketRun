---
name: ponytail-gain
description: >
  Show ponytail's measured impact as a compact scoreboard: less code, less
  cost, more speed, from the benchmark medians. One-shot display, not a
  persistent mode, and not a per-repo number. Trigger: /ponytail-gain,
  "ponytail gain", "what does ponytail save", "show ponytail impact",
  "ponytail scoreboard".
---

# Ponytail Gain

Display this scoreboard when invoked. One-shot: do NOT change mode, write flag
files, or persist anything.

## Scoreboard

```
  ponytail gain                     agentic benchmark (FastAPI + React, n=4)

  Lines of code   ponytail  -54% vs baseline (up to -94% on over-build traps)
  Tokens / Cost   ponytail  -22% tokens / -20% cost
  Speed           ponytail  -27% time
  Safety          ponytail  100% safe (no security/validation guards dropped)

  This repo:  /ponytail-debt  (shortcuts you deferred)
              /ponytail-audit (what's still cuttable)
```

## Honesty boundary

These are benchmark figures, not this repo. NEVER print an invented per-repo
savings number ("you saved X lines/tokens here").
