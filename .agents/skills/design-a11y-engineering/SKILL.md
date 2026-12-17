---
name: design-a11y-engineering
description: >-
  Guides Design Engineer work for BlanketRun: anti-slop visual craft, design
  tokens, state completeness, and mandatory WCAG 2.2 Level AA accessibility.
  Use before building any UI screen, component, or frontend flow.
---

# Design & Accessibility Engineering Skill

## 1. Design Read (Before Writing UI Code)
State a 1-line design direction before coding:
`Reading this as: <surface/app type> for <audience>, with <visual language>, using <tokens/system>.`

Avoid generic LLM defaults (unrequested purple gradients, floating glass cards everywhere, cramped typography, missing empty/error states).

## 2. State Completeness
Every interactive view must explicitly design:
- Loading (skeleton/spinner with `aria-busy="true"` or status announcement)
- Empty (clear message + primary next action)
- Error (human-readable recovery + `role="alert"` / `aria-describedby`)
- Success / Confirmation + Offline/Slow-network behavior

## 3. WCAG 2.2 Level AA Mandatory Gate
- Semantic HTML landmarks (`<header>`, `<nav>`, `<main>`, `<footer>`), one `<h1>`, logical heading levels.
- Native interactive controls (`<button>`, `<a href>`, `<label for>`); never click-hijack `<div>`/`<span>` without full keyboard & ARIA semantics.
- Keyboard navigation: `Tab` / `Shift+Tab`, `Enter` / `Space`, `Escape` to dismiss overlays; visible focus ring (`:focus-visible`); no keyboard traps.
- Contrast: >= 4.5:1 normal text, >= 3:1 large text & UI controls/borders.
- Target size >= 24x24 CSS px; respect `prefers-reduced-motion: reduce`.
