# Ferro: AI agent startup (design lab)

A fictional AI agent startup site, built for an overnight design-lab project. Ferro does operations work (invoice checks, inbox triage, ops reporting) and asks before it acts. The product, prices, companies, and demo data are invented. Nothing here connects to a real service.

## Pages

- `index.html`: landing page with the liquid-metal hero, streaming demo console, run sequence, capability tabs, approval boundary table, integration index, pricing, FAQ, and waitlist form.
- `pricing.html`: plans with a monthly/annual toggle and a plain-terms comparison table.
- `security.html`: security model, data-flow diagram (authored SVG), controls list, subprocessor and reporting notes.
- `waitlist.html`: dedicated waitlist page with the same validated form.

## Variants (skins)

A skin switcher in the header remaps semantic colour, radius, type, and surface tokens live, persists the choice in `localStorage`, and applies it before paint. All four skins share one layout.

1. **Hypermodern glass** (default): dark stage, floating glass header islands, mint accent, pill controls.
2. **Corporate trust**: light navy and white, squared 8px controls, no blur. Boring on purpose.
3. **Tacky neon**: properly tacky. Cyan and magenta glow, scanlines, chrome headline shadow, marquee, uppercase display type. Contrast floors still hold.
4. **Minimal Swiss**: paper, ink, one red, zero radius, Archivo display, ruled section heads.

## Signature technique

The hero object is a raw WebGL fragment shader (no Three.js) in the spirit of the adamperlis liquid-metal reference. Analytic signed distance functions for a disc, a rounded square, the letter F (three smooth-minned boxes), a ring, and a play triangle melt into each other on a timed cycle using smooth-min blending. Chrome shading comes from the SDF gradient: environment stripes, specular highlight, and a tinted rim. Pointer position warps the form slightly.

Performance and fallback rules:

- DPR capped at 1.5, single fullscreen quad, `powerPreference: "low-power"`.
- Pauses when offscreen (IntersectionObserver) or when the tab is hidden.
- `prefers-reduced-motion`: one static frame, settled on the letter F, no loop.
- No WebGL or context loss: a CSS gradient blob with the letter F takes its place.
- Palette uniforms follow the active skin.

Around the object: conversational type at reading size, a two-line headline with the second line muted, and a typed terminal line naming the run command (static under reduced motion).

## Demo console

Scripted multi-turn chat with real state machinery: idle, thinking, tool-running, answering, error, and waiting-for-approval. Four scenarios (invoice check with an approval gate, inbox triage, Monday report, a failing sync with retry), token-by-token streaming with punctuation pauses, tool-call cards with mono arguments and results, a stop control, and a composer that routes free text to scenarios by keyword. Reduced motion makes streaming instant. Screen readers get the finished answer via a polite live region, not the token stream.

## Motion

Two easings do most work (house curve for reveals and theme change, UI curve for controls), transform and opacity only, reveals on about a third of sections, rolling-clone nav labels on hover-capable pointers. Content is visible without JavaScript; hidden reveal states exist only under an `html.js` class set before paint.

## Techniques borrowed

From the design-lab playbook and its reference analyses, re-skinned: adamperlis liquid-metal SDF morph, conversational anti-hero, floating glass pills, and typed intro; degirum restraint (one accent quarantined to action and focus); discovermarket theme-token section alternation; surya label:value index rows; azure wizard-style form errors inline at the source; rolling-clone link labels from the Vide Infra sites. No reference copy, imagery, logos, or brand palettes were used.

## Dependencies

Google Fonts only (Instrument Sans, Archivo, Space Grotesk, IBM Plex Mono), per the playbook CDN allowlist. No JavaScript libraries. The site stays readable if fonts fail.

## Run it

Open `index.html` directly in a browser, or serve the folder:

```sh
python3 -m http.server 8000
# then visit http://localhost:8000
```

Relative paths throughout, so it works from `file://` and from a GitHub Pages project subpath.

## Files

- `css/style.css`: tokens for all four skins plus components. Components consume semantic roles only.
- `js/main.js`: theme switcher, shader, chat demo engine, tabs, accordion, pricing toggle, waitlist validation.
- `assets/favicon.svg`: authored mark.
- `DESIGN.md`: tokens, accent job, do's and don'ts, known gaps.
