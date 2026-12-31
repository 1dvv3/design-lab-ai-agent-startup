# Ferro: AI agent startup (design lab v3)

A fictional AI agent startup site. Ferro does operations work (invoice checks, inbox triage, ops reporting) and asks before it acts. The product, prices, companies, and demo data are invented. Nothing here connects to a real service.

V3 evolves the one style — **Cast Iron** — where v1 carried four switchable looks. The page is a single run of the agent, poured in metal: you push, heat and scroll a pool of liquid iron as it gathers into the shape of the job, stops dead at the approval gate, and cools into a stamped record. Then you operate the gate yourself in the demo ledger. "Approval before action" is the product, so the page enacts it instead of describing it.

## Pages

- `index.html`: the pour (pinned 280svh stage, four beats with per-beat poster compositions under a justified FERRO cast beam), the run ledger demo with a cast side plate, and a spec sheet — approval boundary table, per-run pricing table, cast tool plates, waitlist form.
- `pricing.html`: spec-sheet pricing with a monthly/annual toggle and plain terms.
- `security.html`: the security model stated as a document, same ground, no WebGL.
- `waitlist.html`: dedicated waitlist page with the same validated form.

Subpages are documents from the same foundry: same discreet chrome, square edges, poster sentence headings, a generated cast-bar cut-out, no pinned act.

## The one style: Cast Iron

Warm near-black ground (`#100f0e`), bone ink (`#ece7df`), hairlines, square machined corners on every DOM element so the metal is the only soft thing on the page. No blur, no glass, no glow halos, no DOM gradients. Heat orange (`#ff5a1f`) is quarantined to four jobs: hot metal, the waiting gate, the focus ring, and the one primary action per view. Archivo variable (width axis for beat sentences and the wordmark) plus IBM Plex Mono only where it is earned — tool names, the typed command, the evidence line, tabular figures.

Viewport one is a foundry poster: FERRO justified gutter to gutter as a cast beam, the pool, one poster sentence naming the job, and the interaction set as a sentence: "Hand it **the invoices**, **the tickets**, or **the Monday report**." Pick one and the iron runs the job in miniature — gathers into the sheet while a mono status line reports what it found, stops at the gate heat-rimmed, and waits; the evidence line shows what it is holding (`INV-2291 · billed $1,140 · PO-881 covers $912 · gap $228 · held`). It stays held at the gate until you choose "send it" or "keep it held" in the evidence plate; only then does it squeeze through, flash the ingot, and melt back to the pool with the record kept. Scrolling cancels the miniature and the pour takes over. A plain Waitlist link sits in the nav throughout.

## Signature technique: raw WebGL liquid iron

`js/metal.js` is one hand-written WebGL1 fragment shader, no Three.js, no libraries. Analytic SDFs morph with scroll progress through four beats that mean something:

1. **Pool** — flattened puddle, waiting for work.
2. **Sheet** — cast ledger plate with debossed groove rows (per-job patterns): the work it reads.
3. **Gate** — two cast jaws; the droplet flattens against the gap, heat concentrated at the contact ring. It does not pass.
4. **Ingot** — cast bar with mould parting line, cooling gradient, letter F debossed as a stamp.

Material rules are deliberate: liquid iron reflecting one procedural foundry studio (softbox, warm floor bounce, black flags) through Fresnel, on a real ground line with contact shadow. Heat is blackbody temperature, never a rim-light filter or glow halo.

Interaction, all arriving a beat late like mass:

- Pointer: the droplet is attention, not a cursor pet. It pulls out of the body toward a nearby hand on a spring — stretching along its velocity, surface bulging to meet it, light dragging with the hand — and snaps home when the hand leaves. It never chases across the stage. On load it reaches up once, as if listening, then merges back; any input cancels.
- Press and hold (or hold Space with the stage focused) heats: rim goes emissive, metal softens and spreads. Release cools over ~2s. Arrow keys move the droplet target.
- Click/tap pokes: ripple ring, droplet kicked away.
- Scroll scrubs the pour (hand-rolled, catch-up lerp — no GSAP/Lenis, one pinned act does not need them); scroll velocity sloshes the form. The gate beat holds for a full screen of scroll; scrolling harder only increases the strain.
- Touch: drag moves the droplet (`touch-action: pan-y`, vertical scroll never trapped), tap pokes, no hold-heat — scroll velocity feeds a little heat at the gate instead.

Contract: `js/stage.js` drives the metal only through `FerroMetal.mount(stage, canvas, {onReady, onFallback})`, `setProgress`, `setVelocity`, `setGate`. The static SVG ingot still retires on the `metal-ready` signal after the first frame, not a timer.

Performance: DPR cap 1.5 desktop / 1.25 mobile with adaptive render-scale step-down, 3 shader scene evaluations per pixel (v1 used 5), early discard, pause offscreen and on `visibilitychange`, ~30fps breathing when settled, full stop at a settled ingot. No images anywhere; the shader is the imagery.

## The run ledger

`js/demo.js` is v1's streaming demo state machine rebuilt as a ledger: five scripted runs (invoice check, inbox triage, Monday report, chasing what's overdue, a sync that fails), scenario choice as plain text rows, the typed command `ferro run invoice-check --approve-before-send` opening the ledger, tool-call cards with mono args and results, word-by-word streaming with punctuation pauses, and a state line in plain mono text (Thinking / Running invoices.list / Waiting for you).

Each run behaves like an agent, not a chatbot: Ferro posts a plan before touching a tool and ticks rows off as steps land — the last row is usually the gate, and it only ticks after you decide. Mid-run it asks instead of guessing (the triage run checks whether two outage reports are one incident). Approval blocks show the actual draft, editable before sending, and the sent version is noted in the log. The overdue run catches a customer who already paid and removes them before drafting. Every finished run ends with its record: `run ae29 · 2 tool calls · 1 decision by you · 7s · $0.40 · logged, checkable`.

The invoice run stops at a heat-edged approval block and genuinely waits; the branch is the visitor's click. The failure run times out, stops cleanly with nothing half-synced, and offers retry. Stop cancels mid-run, including a waiting gate. The ledger follows its own foot while it writes, and stops chasing if you scroll away. Screen readers get finished answers via a polite live region, not the token stream. The composer routes free text to scenarios by keyword.

## Fallbacks are acceptance criteria

- `prefers-reduced-motion`: no pin, no scrub, no orbit, no heat. The four beats stack as text with the static ingot still; streaming is instant. Content identical, motion removed.
- No WebGL / context lost / shader failure: static SVG ingot still, beats and demo unaffected.
- No JS: all copy, tables and form readable; the demo shows its opening exchange as static ledger rows (cleared and re-entered live on init, never duplicated); the command line is present as text.
- Mobile 390px is a composition: 260svh runway, beat sentence below the stage, tables scroll inside their own region with captions visible, targets ≥44px, no horizontal overflow.

## Kept from v1, on purpose

The fictional world and its specifics (INV-2291, the $228 gap, PO-881, Corvid Packaging, Halloway Print, North Pier), the approval boundary table, per-run pricing with failed runs free, the failure scenario shown on purpose, demo data labelled as demo data, and the accessibility plumbing. Deleted: the look-picker and all four looks, the two-column hero with its small explanatory notes, glass header islands, pill controls, capability tabs, pricing cards, chat bubbles, chips, and the morphing logo shapes that meant nothing.

## Dependencies

Google Fonts only (Archivo variable, IBM Plex Mono), both OFL. No JavaScript libraries. The site stays readable if fonts fail.

## Run it

Open `index.html` directly in a browser, or serve the folder:

```sh
python3 -m http.server 8000
# then visit http://localhost:8000
```

Relative paths throughout, so it works from `file://` and from a GitHub Pages project subpath.

## Files

- `css/style.css`: the Cast Iron system — tokens, pour stage, ledger, spec sheet, forms.
- `js/metal.js`: raw WebGL liquid-iron shader and pointer/heat/gate physics (contract API in its header).
- `js/demo.js`: run-ledger state machine — scenarios, streaming, approval branch, failure/retry, Stop.
- `js/stage.js`: document glue — menu, waitlist form, billing toggle, typed command, scroll choreography.
- `assets/favicon.svg`: authored mark.
- `DESIGN.md`: tokens, accent job, do's and don'ts, known gaps.
