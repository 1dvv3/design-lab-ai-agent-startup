# Settle: AI agent startup (design lab, pass 4 rebuild)

A fictional AI agent for the jobs nobody owns — late invoices, stale
tickets, the Friday report. It drafts and prepares; anything that leaves
the building waits for your approval. The product, prices, companies and
demo data are invented. Nothing here connects to a real service.

Rebuilt from scratch in pass 4
(tag `pre-rebuild` preserves the previous site). One particle field, five states:
drifting → gathering → holding → settled / scattered. Every dot is a
task; the amber dot is the agent holding it for you. Amber appears only
in the holding state.

## Pages

- `index.html` — landing scroll narrative of one specimen job, the demo,
  the gate, the limits, a specimen run record, price in one breath, join.
- `pricing.html` — $2 per settled job, charged / never-charged, a cap.
- `security.html` — boundaries: what it can read, draft, and never do.
- `waitlist.html` — one field; your dot joins the field.

## System

Bricolage Grotesque poster display, Instrument Serif Italic for one word
per headline, Martian Mono for run records. Warm ink-black `#0B0A08`,
bone `#F2EDE3`, periwinkle `#A9B6FF`, amber `#FFB020` (holding only).
Tokens and shared components live in `css/style.css`; secondary pages
add `css/pages.css`. The field (`canvas#field`, `js/field.js`) exposes
`window.SettleField = { setState, burst, setHolding }`; the page is
complete with the field absent. The demo (`section#demo`, `js/demo.js`)
is a labelled specimen: the choices are real, the invoice isn't.

Free only: Google Fonts (OFL). No build step; relative paths throughout,
so it works from a GitHub Pages project subpath.
