# Settle — design notes

One particle field is the whole visual system. Every dot is a task;
the accent is the agent touching it. The same stars are never
recreated — they morph between states as the story moves:
drifting (galaxy) → gathering → holding → settled / scattered.
Secondary pages reuse the field: pricing counts, security is
bounded, the waitlist dot joins.

## Rules

- Amber `#FFB020` means holding, and nothing else. It appears only
  when work is stopped at the gate waiting for a person.
- Warm ink-black `#0B0A08` ground, bone `#F2EDE3` type, periwinkle
  starlight `#A9B6FF` and deep star blue `#4A5FC1` particles.
  No gradients, no glow, no gradient text. One bone inversion
  section is allowed (the gate).
- Bricolage Grotesque at poster scale, mixed case; Instrument Serif
  Italic for exactly one lowercase word per headline; Martian Mono
  for run records and data.
- No labels, tags, pills, logo strips, card grids, testimonial
  cards or FAQ accordions. The specimen run record is the proof.
- Copy is plain and specific: "Nothing sends until you say so."
  Price is one breath: $2 per settled job, nothing for scattered.
- Chrome is discreet: wordmark, four plain words, fully opaque
  header once scrolled so text never ghosts through the nav.
- All content is in normal flow; the only fixed layers are the
  field, its poster and the header. Nothing is positioned over
  text, so overlap at any scroll position is impossible by
  construction.

## Field

`js/field.js` — one `THREE.Points` draw call, stateless
vertex-shader motion, Three.js lazy-loaded from a pinned CDN after
first paint. API: `window.SettleField = { setState, burst,
setHolding, getState, ready }`; `body[data-field-state]` mirrors
state. Budgets ~40k/16k/9k particles with DPR caps and an adaptive
ladder. Mouse repel/swirl, press-hold gravity well, drag rotate;
touch never blocks scroll. Poster-first
(`assets/field-poster.webp`, rendered by the engine),
reduced-motion static frame, no-WebGL poster fallback. The page
is complete with the field absent.

## Demo

A labelled specimen: "The choices are real; the invoice isn't."
Pick a job, watch the plan gather, answer one clarifying question,
edit the draft, then decide at the gate — approve settles it with
a run record, scatter costs nothing.
