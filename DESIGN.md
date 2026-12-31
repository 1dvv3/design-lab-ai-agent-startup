---
name: Ferro design system
description: Cast Iron. One run of the agent poured in liquid metal; the approval gate enacted, not described. One style, committed — no alternate looks.
colors:
  ground: "#100f0e"
  sheet: "#171514"
  ink: "#ece7df"
  muted: "rgba(236,231,223,.74)"
  faint: "rgba(236,231,223,.64)"
  line: "rgba(236,231,223,.16)"
  line-strong: "rgba(236,231,223,.34)"
  heat: "#ff5a1f"
  bad: "#ff7a72"
typography:
  beam: { family: "Archivo variable", size: "clamp(3.4rem, 8.6vw, 8rem)", weight: 800, width: "125%", lineHeight: 0.82, note: "FERRO justified gutter to gutter, collapses into chrome on pour" }
  beat: { family: "Archivo variable", size: "clamp(2.6rem, 6.4vw, 5.9rem)", weight: 650, width: "112-125% (--beat-wdth)", lineHeight: 1.0, tracking: "-0.03em" }
  section: { family: "Archivo variable", size: "clamp(2.2rem, 4.6vw, 3.8rem)", weight: 650, width: "118%", lineHeight: 1.02, tracking: "-0.02em" }
  body: { family: "Archivo variable", size: "1.0625rem", weight: 400, lineHeight: 1.6 }
  small: { family: "Archivo variable", size: "0.875rem", weight: 400, lineHeight: 1.6 }
  mono: { family: "IBM Plex Mono", size: "0.875rem", weight: 400, lineHeight: 1.6 }
rounded: { everything-dom: "0" }
spacing: [4, 8, 12, 16, 24, 32, 48, 64, 96]
components:
  button-primary: { background: "{colors.heat}", color: "#160a04", radius: "0", minHeight: "48px" }
  approval: { background: "{colors.sheet}", border: "1px line-strong", note: "full cast plate, heat only in held square + primary; no side-stripes anywhere" }
---

# Ferro design notes (v3 — Cast Iron, evolved)

## Overview

Ferro is iron. V1 treated that as a logo pun across four switchable looks; v2 treats it as the material the whole site is cast from. One committed style: warm near-black ground, bone ink, hairlines, square machined edges on every DOM element so the liquid metal is the only soft thing on the page. The format is one run of the agent poured in metal — pool, sheet, gate, ingot — followed by a run ledger the visitor operates and a spec sheet. The approval gate is the product, so Act 1 teaches it physically (the droplet strains and does not pass) and Act 2 makes the visitor decide it.

## Colors

One ground, one ink, hairlines. `--ground` warm iron near-black, `--sheet` one step up for ledger blocks, `--ink` bone, `--muted`/`--faint` bone at alpha for secondary text, `--line`/`--line-strong` for rules.

Heat orange has a written job and is prohibited everywhere else: hot metal in the shader, the waiting approval gate (edge + state square), the focus ring, and the one primary action per view. Never backgrounds, card fills, body text, decoration, or gradients. Semantic colour lives in the demo only: ok is ink (no mint), warn is heat, bad is `--bad` as text/border only.

The shader palette is fixed and warm: deep warm grey, mid silver-grey, broad soft top light, heat-orange emissive rim driven by heat/gate state. Dull, heavy, pitted. No chrome environment stripes, no iridescence, no glow halo, no white orb — liquid chrome is the templating this design exists to refuse.

## Typography

Archivo variable for everything textual; the width axis is used sparingly (beat sentences and wordmark expanded, body normal) so type reads stamped rather than friendly. IBM Plex Mono only where earned: tool names/args/results, the typed command, the evidence line, the demo state line, tabular figures. Sentence case throughout; no uppercase display shouting, no eyebrow labels, no tags or chips. The object is the poster — beat sentences are large but there is no giant cropped wordmark and no 10:1 display jump.

Beat 1 names the job and the approval boundary in one breath, with the literal evidence line (`INV-2291 · billed $1,140 · PO-881 covers $912 · gap $228 · held`) in viewport one. No small note under anything explaining the thing.

## Layout

Three acts, then a spec sheet. No hero block, no section-head units, no alternating bands, no cards.

- Act 1: pinned stage, ~320svh scroll (260svh mobile). Metal centre-stage, FERRO wordmark and plain text nav (Waitlist link always present), one beat sentence at a time across the foot, crossfading at progress thresholds. No buttons in the opening.
- Act 2: run ledger at text measure, left-aligned to the gutter. Sentence heading, typed command, four scenario text rows, plain mono state line, transcript as hairline rows (who + text), tool calls as square mono blocks, approval as a heat-edged block with two square buttons.
- Act 3: one continuous spec sheet — approval boundary table, pricing as a table, integrations as prose, waitlist form. FAQ lives on subpages, not index.
- Subpages: same ground and header, spec-sheet layout, sentence headings, static ingot mark, no WebGL, no pin.

## Elevation and depth

None. No blur, no glass, no shadows, no DOM gradients (chrome lives only in the shader and the static fallback still). Depth is the metal's contact shadow and hairline structure.

## Shapes

Radius 0 on every DOM element — buttons, panels, inputs, tables, state squares. The metal is the only organic shape. The F appears once, debossed as a stamp in the ingot, never as a morph target or chrome-ball logo.

## Components

Header: plain text wordmark left, text links right, underline on hover (heat underline), square Menu button on mobile. Buttons: one filled heat primary per view, quiet hairline secondary, both square, ≥48px. Ledger rows, tool blocks, approval/error blocks as above; the approval heat edge cools to ink once approved, to a hairline once declined or stopped — the record of the decision stays visible. State line carries a square indicator: faint idle, ink pulsing while working, heat pulsing while waiting for you, bad on error. Forms: labels above fields, inline errors naming the fix, success state in place. Tables: hairline rows, sentence captions, tabular numerals, scroll inside their own region on mobile.

## Motion

One signature ease (`cubic-bezier(.25,.74,.22,.99)`) for DOM; springs and lerps for the metal, everything arriving a beat late. No reveal-on-scroll system: beat sentences change with scrub, Acts 2–3 are still, ledger rows enter with a 6px rise as they are written. Hover is underline/colour only; nothing lifts, nothing glows. Streaming text stays because it is the product, with Stop. Hand-rolled scrub with catch-up smoothing; no GSAP, no Lenis, native touch scroll untouched.

## Responsive behavior

Mobile is a composition, not a squeeze: stage pinned with the beat sentence below it, 260svh runway, touch drag moves the droplet on the horizontal axis (`touch-action: pan-y`), tap pokes, hold-heat disabled on touch. Ledger and spec sheet stack to one column, tool/approval blocks go full measure, tables scroll in-region with captions visible, targets ≥44px, no horizontal overflow at 390px or 320px.

## Fallbacks

Reduced motion: no pin or scrub, four beats stacked with the static ingot, instant streaming, identical content. No WebGL or context loss: static SVG ingot still. No JS: everything readable, demo opening exchange as static rows, command as text. From-states live in JS only, never `opacity:0` in CSS.

## Do's and Don'ts

Do: keep the metal the single spectacle and give every shape a meaning. Do: put numbers inside the sentence or evidence line they prove. Do: label demo data as demo data, show the failure case, let the gate actually wait.
Don't: left one-liner hero with a small note under it. Don't: eyebrow labels, tags, chips, badges, state pills, chat bubbles, pricing cards, glass islands, pill radius. Don't: mint/violet accent, chrome orb, iridescence, glow. Don't: a second style, ever — commitment is the design.

## Known gaps

No real backend: waitlist and demo are front-end simulations, labelled as such. Shader frame time is verified under SwiftShader only; real-phone GPU timing is unmeasured (adaptive render scale is the guard). The ingot F is an SDF stamp approximation, not a font outline. No photography anywhere — the shader is the imagery, deliberately.
