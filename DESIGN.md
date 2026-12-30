---
name: Ferro design system
description: Conversational type around one liquid-metal object. Accent job is action and focus only. Display signature is body-size conversation, not poster type, in the default skin.
colors:
  glass-canvas: "#0a0b0e"
  glass-surface: "#12141a"
  glass-surface-2: "#191c24"
  glass-ink: "#f2f3f6"
  glass-muted: "#a7abb8"
  glass-accent: "#7dd8c3"
  trust-canvas: "#f4f7fa"
  trust-surface: "#ffffff"
  trust-ink: "#12263f"
  trust-muted: "#43566b"
  trust-accent: "#1b5fc1"
  neon-canvas: "#07060e"
  neon-surface: "#100e1c"
  neon-ink: "#f4f2ff"
  neon-muted: "#c9c2e8"
  neon-accent: "#22e6ff"
  neon-accent-2: "#ff2e88"
  swiss-canvas: "#f7f5f0"
  swiss-surface: "#fffdf8"
  swiss-ink: "#111110"
  swiss-muted: "#4c4c48"
  swiss-accent: "#d9001b"
typography:
  display: { family: "Instrument Sans", size: "clamp(2.4rem, 5.4vw, 4.6rem)", weight: 500, lineHeight: 1.02, tracking: "-0.035em" }
  section: { family: "Instrument Sans", size: "clamp(1.7rem, 3vw, 2.5rem)", weight: 500, lineHeight: 1.08, tracking: "-0.025em" }
  body: { family: "Instrument Sans", size: "1rem", weight: 400, lineHeight: 1.6 }
  small: { family: "Instrument Sans", size: "0.875rem", weight: 400, lineHeight: 1.55 }
  mono: { family: "IBM Plex Mono", size: "0.8125rem", weight: 400, lineHeight: 1.6 }
rounded: { control: "10px", panel: "16px", pill: "999px" }
spacing: [4, 8, 12, 16, 24, 32, 48, 64, 96]
components:
  button-primary: { background: "{colors.glass-accent}", color: "#07110e", radius: "{rounded.pill}" }
  panel: { background: "{colors.glass-surface}", border: "1px hairline", radius: "{rounded.panel}" }
---

# Ferro design notes

## Overview
Ferro is a fictional agent for operations work: invoice checks, ticket triage, report assembly. The page talks at reading size and lets one object carry the drama. That object is a liquid-metal form rendered by a fragment shader. It melts between a disc, a rounded square, the letter F, a ring, and a play triangle. Everything else stays quiet: hairlines, one accent, generous space.

Four skins remap the same tokens: hypermodern glass (default), corporate trust, tacky neon, minimal Swiss. The switcher is a native select in the header, persisted in localStorage, applied before paint by an inline script.

## Colors
Semantic roles only in components: `--canvas`, `--surface`, `--surface-2`, `--ink`, `--muted`, `--line`, `--accent`, `--on-accent`, `--focus`, plus semantic `--ok`, `--warn`, `--bad`. No raw hex in components.

Accent job, every skin: primary action, focus ring, active state, links. Prohibited: section backgrounds, card fills, body text, decoration. Tacky neon is the one exemption. There the second neon, glow, scanlines, and chrome text are the genre, committed fully. Body text still holds 4.5:1 or better on its ground.

Glass skin is dark because the metal object needs a dark stage to read as chrome. Trust and Swiss skins are light controls proving the layout does not depend on darkness.

## Typography
Instrument Sans for conversation and UI, IBM Plex Mono only for code, tool names, terminal lines, and data. Archivo and Space Grotesk load for the Swiss and neon display voices. Ratio 1.25 for UI steps, with the hero as a deliberate jump. Body floor 16px. Display tracking tightens with size. Sentence case everywhere except neon, where caps are period costume.

The hero headline is two lines at conversational scale next to the object, first line ink, second line muted. No kicker above it. The typed terminal line under the actions is real content: it names the command that starts a run.

## Layout
Content max 1240px, gutter clamp(20px, 4vw, 48px). Whitespace philosophy: space first, hairline second, surface lift third. Sections differ in structure: conversation hero, demo panel, numbered run sequence (a real sequence, so numbers earn their place), capability rows with a product visual, approval table, integration index rows, pricing, FAQ accordion, waitlist form.

## Elevation and depth
Border or surface lift, never both with a wide shadow. Glass skin uses blur only on the floating header pills and demo chrome, over the shader stage, for legibility. Other skins remove blur entirely. Neon adds glow because the variant demands it.

## Shapes
One radius geometry per skin: glass 16px panels and pill controls, trust 10px, Swiss 0, neon clipped corners on panels with pill buttons. The shader object is the only organic shape on the page.

## Components
Header: floating islands (wordmark pill, nav pill, actions pill) with rolling-clone link labels on hover-capable pointers. Buttons: one filled primary per band, quiet secondary with hairline. Demo panel: state pill (idle, thinking, tool, answer, error), message list, tool-call cards with mono arguments and results, composer with scenario chips. Forms: labels above fields, inline errors naming the fix, success state in place. Tables: hairline rows, tabular numerals, right-aligned numbers.

## Do's and Don'ts
Do: keep the object as the single spectacle. Do: put numbers inside the sentence they prove. Do: label demo data as demo data.
Don't: gradient text in default skins, purple to blue anything, icon tile card grids, stat strips, kickers above headings, glow outside neon, monospace as costume, arrows after every link, invented customer logos or testimonials.

## Responsive behavior
Below 860px the hero stacks with the object first at 4:3, nav collapses behind a menu button, demo tool cards wrap, tables scroll inside their own region with a visible label. Controls stay 44px or taller. No horizontal page overflow at 320px. Short wide screens shrink the hero object via a max-height query.

## Motion
Two easings do most work: `--ease-house` for reveals and theme change, `--ease-ui` for controls. Transform and opacity only. Reveals on about a third of sections. Shader pauses offscreen and when the tab hides, caps DPR at 1.5, and renders one static frame under reduced motion. Streaming text is the product demo, so it stays, with a stop control. Reduced motion makes streaming instant.

## Known gaps
No real backend: waitlist and demo are front-end simulations, labelled as such. No generated photography; product visuals are authored HTML and SVG. Shader letterform is an analytic SDF approximation of F, not a font outline.
