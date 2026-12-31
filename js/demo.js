/* Settle — specimen demo (Pass 4 rebuild, content/demo builder).
 *
 * Owns: this file + the section#demo markup. Nothing else.
 *
 * Integration contract for the layout / field builders:
 *   - Layout: put <section id="demo"></section> where the demo belongs and
 *     load this script (defer is fine). If the section is empty, demo.js
 *     renders the full markup itself. If the section already contains the
 *     static markup from v4-plans/ai-demo-section.html, demo.js enhances it
 *     (JS job data below is the source of truth and re-renders the stage).
 *   - Styles: scoped styles are injected once as <style id="settle-demo-styles">
 *     so the demo drops in before css/style.css lands. To move them into
 *     style.css instead, copy the CSS string and set
 *     <section id="demo" data-demo-styles="external"> to suppress injection.
 *     Tokens are read from --bone/--coal/--star/--amber (layout naming:
 *     --ink there is bone, --coal is ink-black) if the layout defines
 *     them, falling back to the brief values.
 *   - Field: drives window.SettleField if present —
 *       setState('galaxy'|'gathering'|'holding'|'settled'|'scattered')
 *       setHolding(true|false), burst() on approve. Per ai-field-contract.md
 *       the clarifying-question beat is setState('gathering',{duration:2.2})
 *       + setHolding(true) — amber core over plan lines, field paused.
 *     Every call is guarded; with no field the demo is fully operable and
 *     mirrors state on section[data-demo-state] (and body[data-field-state]
 *     only when no field is present, so it never fights the real field).
 *   - Events: dispatches CustomEvent('settle:demo', {detail:{state, job}})
 *     on the section at every state change, for scroll/field choreography.
 */
(function () {
  'use strict';

  var section = document.getElementById('demo');
  if (!section) return;

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ------------------------------------------------------------------ data */

  var JOBS = [
    {
      id: 'invoice',
      title: 'Chase invoice #1042',
      detail: 'Hartley & Co · $1,240 · 19 days late',
      plan: [
        'Read the ledger entry for invoice #1042.',
        'Check whether anything has been paid since it was issued.',
        'Draft a chase in your usual wording.',
        'Hold it at the gate. Nothing sends without you.'
      ],
      question: 'They paid $620 on the 3rd — half of it. Chase the remaining $620 now, or give them until Friday?',
      answers: [
        { id: 'now', text: 'Chase the remaining $620 now.' },
        { id: 'friday', text: 'Give them until Friday, then chase.' }
      ],
      drafts: {
        now: {
          to: 'accounts@hartleyandco.example',
          subject: 'Invoice #1042 — $620 still owing',
          body: 'Morning,\n\nThanks for the $620 that landed on the 3rd. That leaves $620 on invoice #1042, which was due 19 days ago.\n\nCould you settle the rest this week? If something about the invoice looks wrong, tell me and I will look at it properly.\n\nThanks,\nDana'
        },
        friday: {
          to: 'accounts@hartleyandco.example',
          subject: 'Invoice #1042 — the remaining $620',
          body: 'Morning,\n\nThanks for the $620 that landed on the 3rd. That leaves $620 on invoice #1042.\n\nNo rush before Friday — if it can be settled by then, that closes it out. If something about the invoice looks wrong, tell me and I will look at it properly.\n\nThanks,\nDana'
        }
      },
      sentLine: 'The chase was sent to Hartley & Co.',
      receipt: 'receipt #1042'
    },
    {
      id: 'refund',
      title: 'Answer the refund ticket',
      detail: 'Mara · order #881 · a jumper with a pulled thread · $86',
      plan: [
        'Read the ticket and order #881.',
        'Check the returns window — she is on day 24 of 30.',
        'Draft the reply, and the refund note behind it.',
        'Hold both at the gate. Nothing sends without you.'
      ],
      question: 'She asked for a refund, but her size is back in stock. Offer the exchange first, or refund her straight away?',
      answers: [
        { id: 'exchange', text: 'Offer the exchange first.' },
        { id: 'refund', text: 'Refund her straight away.' }
      ],
      drafts: {
        exchange: {
          to: 'mara@example.com',
          subject: 'Re: Order #881 — the pulled thread',
          body: 'Hi Mara,\n\nSorry about the pulled thread — that should not have left us like that.\n\nYour size is back in stock, so I can send a replacement today with a return label for the faulty one. Or, if you would rather, I can refund the $86 instead. Either is fine; just say which.\n\nThanks for telling us,\nDana'
        },
        refund: {
          to: 'mara@example.com',
          subject: 'Re: Order #881 — your refund',
          body: 'Hi Mara,\n\nSorry about the pulled thread — that should not have left us like that.\n\nI have refunded the $86 to your original payment method; it usually lands within three business days. No need to send the jumper back.\n\nThanks for telling us,\nDana'
        }
      },
      sentLine: 'The reply was sent to Mara.',
      receipt: 'receipt #881'
    },
    {
      id: 'report',
      title: 'Write the Friday report',
      detail: 'Last week’s sales, for the team · ready before standup',
      plan: [
        'Pull last week’s sales, day by day.',
        'Compare them with the week before.',
        'Draft the summary the team actually reads.',
        'Hold it at the gate. Nothing sends without you.'
      ],
      question: 'Saturday was down 18% — the roadworks outside the shop, most likely. Name that in the report, or just give the numbers?',
      answers: [
        { id: 'name', text: 'Name the roadworks. It explains Saturday.' },
        { id: 'numbers', text: 'Just the numbers. Keep it clean.' }
      ],
      drafts: {
        name: {
          to: 'team@example.com',
          subject: 'Friday report — last week',
          body: 'Last week, in short:\n\nSales were $18,420, up 6% on the week before. Thursday was the strongest day we have had this quarter. Saturday was down 18%, which lines up with the roadworks closing the street outside — foot traffic, not demand.\n\nRefunds were 9, all inside the usual range. Nothing needs a decision this week.\n\n— Dana'
        },
        numbers: {
          to: 'team@example.com',
          subject: 'Friday report — last week',
          body: 'Last week, in short:\n\nSales were $18,420, up 6% on the week before. Thursday was the strongest day we have had this quarter. Saturday was down 18%.\n\nRefunds were 9, all inside the usual range. Nothing needs a decision this week.\n\n— Dana'
        }
      },
      sentLine: 'The report was sent to the team.',
      receipt: 'receipt #FRI-118'
    }
  ];

  /* ---------------------------------------------------------------- styles */

  var CSS = [
    '#demo{--d-bone:var(--bone,#F2EDE3);--d-ink:var(--coal,#0B0A08);',
    '--d-star:var(--star,#A9B6FF);--d-amber:var(--amber,#FFB020);',
    '--d-muted:rgba(242,237,227,.76);--d-faint:rgba(242,237,227,.58);',
    '--d-line:rgba(242,237,227,.18);--d-line-strong:rgba(242,237,227,.38);',
    '--d-display:var(--sans,"Bricolage Grotesque",system-ui,sans-serif);',
    '--d-serif:var(--serif,"Instrument Serif",Georgia,serif);',
    '--d-mono:var(--mono,"Martian Mono",ui-monospace,monospace);',
    'position:relative;color:var(--d-bone);font-family:var(--d-display);',
    'padding:0;}',
    '#demo:not(.chapter){padding:clamp(88px,13vh,152px) clamp(20px,4.5vw,64px)}',
    '#demo *{box-sizing:border-box}',
    '#demo .demo-inner{max-width:1240px;margin:0 auto}',
    '#demo .demo-h{margin:0;font-weight:560;letter-spacing:-.02em;line-height:.98;',
    'font-size:clamp(46px,7.4vw,108px);max-width:11em}',
    '#demo .demo-h em{font-family:var(--d-serif);font-style:italic;font-weight:400;',
    'letter-spacing:-.01em;font-size:1.04em}',
    '#demo .demo-specimen{margin:clamp(22px,3.4vh,36px) 0 0;font-size:clamp(17px,1.6vw,20px);',
    'line-height:1.55;color:var(--d-muted);max-width:36em}',
    '#demo .demo-status{margin:clamp(30px,4.6vh,52px) 0 0;font-family:var(--d-mono);',
    'font-size:13px;letter-spacing:.02em;color:var(--d-faint);display:flex;',
    'align-items:center;gap:10px;min-height:20px}',
    '#demo .demo-status .dot{width:8px;height:8px;border-radius:50%;flex:none;',
    'background:var(--d-star);transition:background .4s ease}',
    '#demo[data-demo-state="holding"] .demo-status .dot,',
    '#demo[data-demo-state="asking"] .demo-status .dot{background:var(--d-amber)}',
    '#demo[data-demo-state="settled"] .demo-status .dot{background:var(--d-bone)}',
    '#demo[data-demo-state="scattered"] .demo-status .dot{background:var(--d-faint)}',
    '#demo .demo-stage{margin-top:clamp(18px,2.6vh,28px)}',
    '#demo :focus-visible{outline:2px solid var(--d-star);outline-offset:3px}',
    /* choose */
    '#demo .demo-jobs{list-style:none;margin:0;padding:0;border-bottom:1px solid var(--d-line)}',
    '#demo .demo-job{display:grid;grid-template-columns:72px 1fr auto;align-items:center;',
    'gap:clamp(14px,3vw,36px);width:100%;text-align:left;background:none;border:0;',
    'border-top:1px solid var(--d-line);color:inherit;font:inherit;cursor:pointer;',
    'padding:clamp(22px,3.6vh,34px) 4px;min-height:56px}',
    '#demo .demo-job-title{display:block;font-size:clamp(26px,3.6vw,44px);font-weight:540;',
    'letter-spacing:-.015em;line-height:1.05;transition:transform .45s cubic-bezier(.25,.74,.22,.99)}',
    '#demo .demo-job-detail{display:block;margin-top:8px;font-family:var(--d-mono);',
    'font-size:13px;color:var(--d-faint);line-height:1.5}',
    '#demo .demo-job-arrow{font-size:clamp(22px,2.6vw,34px);color:var(--d-faint);',
    'transition:transform .45s cubic-bezier(.25,.74,.22,.99),color .3s ease}',
    '#demo .demo-job:hover .demo-job-title,#demo .demo-job:focus-visible .demo-job-title{transform:translateX(8px)}',
    '#demo .demo-job:hover .demo-job-arrow,#demo .demo-job:focus-visible .demo-job-arrow{',
    'transform:translateX(6px);color:var(--d-star)}',
    '#demo .demo-cluster{position:relative;width:64px;height:52px;flex:none}',
    '#demo .demo-cluster i{position:absolute;width:5px;height:5px;border-radius:50%;',
    'background:var(--d-bone);opacity:.55;',
    'transition:transform .6s cubic-bezier(.25,.74,.22,.99),opacity .4s ease,background .4s ease}',
    '#demo .demo-cluster i:nth-child(1){left:2px;top:6px}',
    '#demo .demo-cluster i:nth-child(2){left:26px;top:0}',
    '#demo .demo-cluster i:nth-child(3){left:52px;top:10px}',
    '#demo .demo-cluster i:nth-child(4){left:12px;top:26px}',
    '#demo .demo-cluster i:nth-child(5){left:40px;top:30px}',
    '#demo .demo-cluster i:nth-child(6){left:6px;top:44px}',
    '#demo .demo-cluster i:nth-child(7){left:56px;top:42px}',
    '#demo .demo-job:hover .demo-cluster i,#demo .demo-job:focus-visible .demo-cluster i{',
    'opacity:1;background:var(--d-star)}',
    '#demo .demo-job:hover .demo-cluster i:nth-child(1),#demo .demo-job:focus-visible .demo-cluster i:nth-child(1){transform:translate(24px,14px)}',
    '#demo .demo-job:hover .demo-cluster i:nth-child(2),#demo .demo-job:focus-visible .demo-cluster i:nth-child(2){transform:translate(2px,20px)}',
    '#demo .demo-job:hover .demo-cluster i:nth-child(3),#demo .demo-job:focus-visible .demo-cluster i:nth-child(3){transform:translate(-22px,10px)}',
    '#demo .demo-job:hover .demo-cluster i:nth-child(4),#demo .demo-job:focus-visible .demo-cluster i:nth-child(4){transform:translate(16px,-2px)}',
    '#demo .demo-job:hover .demo-cluster i:nth-child(5),#demo .demo-job:focus-visible .demo-cluster i:nth-child(5){transform:translate(-10px,-6px)}',
    '#demo .demo-job:hover .demo-cluster i:nth-child(6),#demo .demo-job:focus-visible .demo-cluster i:nth-child(6){transform:translate(22px,-20px)}',
    '#demo .demo-job:hover .demo-cluster i:nth-child(7),#demo .demo-job:focus-visible .demo-cluster i:nth-child(7){transform:translate(-26px,-18px)}',
    /* work surface */
    '#demo .demo-work{border-top:1px solid var(--d-line);padding-top:clamp(26px,4vh,44px);',
    'max-width:880px;animation:demo-in .5s cubic-bezier(.25,.74,.22,.99) both}',
    '@keyframes demo-in{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}',
    '#demo .demo-work-h{margin:0 0 clamp(20px,3vh,32px);font-size:clamp(28px,3.8vw,46px);',
    'font-weight:540;letter-spacing:-.015em;line-height:1.08}',
    '#demo .demo-work-h:focus,#demo .demo-question:focus,',
    '#demo .demo-gate-line:focus,#demo .demo-result-h:focus{outline:none}',
    '#demo .demo-plan{list-style:none;margin:0;padding:0}',
    '#demo .demo-plan li{display:flex;gap:16px;align-items:baseline;',
    'padding:15px 0;border-top:1px solid var(--d-line);',
    'font-size:clamp(17px,2vw,21px);line-height:1.45;color:var(--d-faint);',
    'opacity:.45;transition:opacity .5s ease,color .5s ease}',
    '#demo .demo-plan li:last-child{border-bottom:1px solid var(--d-line)}',
    '#demo .demo-plan .p-dot{width:8px;height:8px;border-radius:50%;flex:none;',
    'border:1px solid var(--d-line-strong);transform:translateY(-1px);',
    'transition:background .4s ease,border-color .4s ease}',
    '#demo .demo-plan li.is-checked{opacity:1;color:var(--d-bone)}',
    '#demo .demo-plan li.is-checked .p-dot{background:var(--d-star);border-color:var(--d-star)}',
    '#demo .demo-quiet{margin-top:26px;background:none;border:0;padding:8px 0;cursor:pointer;',
    'font:inherit;font-size:16px;color:var(--d-muted);text-decoration:underline;',
    'text-underline-offset:4px;text-decoration-color:var(--d-line-strong)}',
    '#demo .demo-quiet:hover{color:var(--d-bone);text-decoration-color:var(--d-star)}',
    /* question */
    '#demo .demo-q-dot{width:11px;height:11px;border-radius:50%;background:var(--d-amber);',
    'margin-bottom:22px}',
    '#demo .demo-question{margin:0;font-size:clamp(26px,3.6vw,42px);font-weight:500;',
    'letter-spacing:-.012em;line-height:1.22;max-width:22em}',
    '#demo .demo-answers{margin-top:clamp(26px,4vh,40px);border-bottom:1px solid var(--d-line)}',
    '#demo .demo-answer{display:flex;justify-content:space-between;align-items:center;gap:20px;',
    'width:100%;text-align:left;background:none;border:0;border-top:1px solid var(--d-line);',
    'color:inherit;font:inherit;font-size:clamp(18px,2.2vw,23px);line-height:1.35;',
    'cursor:pointer;padding:22px 4px;min-height:56px}',
    '#demo .demo-answer span:last-child{color:var(--d-faint);transition:transform .4s ease,color .3s ease}',
    '#demo .demo-answer:hover span:last-child,#demo .demo-answer:focus-visible span:last-child{',
    'transform:translateX(6px);color:var(--d-star)}',
    /* draft paper */
    '#demo .demo-draft-note{margin:0 0 22px;font-size:17px;line-height:1.55;color:var(--d-muted);max-width:34em}',
    '#demo .demo-paper{background:var(--d-bone);color:var(--d-ink);',
    'padding:clamp(22px,3.4vw,40px);transform:rotate(-.35deg);',
    'box-shadow:14px 14px 0 rgba(169,182,255,.16);',
    'transition:transform .5s cubic-bezier(.25,.74,.22,.99)}',
    '#demo .demo-paper:focus-within{transform:rotate(0);outline:2px solid var(--d-star);outline-offset:4px}',
    '#demo .demo-paper-meta{font-family:var(--d-mono);font-size:13px;line-height:1.9;',
    'border-bottom:1px solid rgba(11,10,8,.22);padding-bottom:14px;margin-bottom:18px;',
    'overflow-wrap:anywhere}',
    '#demo .demo-paper label{display:block;font-family:var(--d-mono);font-size:12px;',
    'letter-spacing:.04em;color:rgba(11,10,8,.62);margin-bottom:10px}',
    '#demo .demo-paper textarea{width:100%;border:0;background:transparent;resize:vertical;',
    'font-family:var(--d-display);font-size:18px;line-height:1.6;color:var(--d-ink);',
    'min-height:230px;padding:0}',
    '#demo .demo-paper textarea:focus{outline:none}',
    /* gate + actions */
    '#demo .demo-gate{margin-top:clamp(34px,5.4vh,56px)}',
    '#demo .demo-gate-line{margin:0;font-size:clamp(30px,4.4vw,54px);font-weight:540;',
    'letter-spacing:-.015em;line-height:1.08;display:flex;align-items:baseline;gap:18px}',
    '#demo .demo-gate-line .g-dot{width:12px;height:12px;border-radius:50%;flex:none;',
    'background:var(--d-amber);transform:translateY(-4px)}',
    '#demo .demo-gate-note{margin:16px 0 0;font-size:17px;line-height:1.55;color:var(--d-muted);max-width:36em}',
    '#demo .demo-actions{margin-top:clamp(26px,4vh,40px);display:flex;flex-wrap:wrap;gap:16px}',
    '#demo .demo-approve,#demo .demo-hold-btn{background:var(--d-bone);color:var(--d-ink);',
    'border:1px solid var(--d-bone);font:inherit;font-size:18px;font-weight:560;cursor:pointer;',
    'min-height:58px;padding:16px 34px;transition:background .3s ease,border-color .3s ease}',
    '#demo .demo-approve:hover,#demo .demo-hold-btn:hover{background:var(--d-star);border-color:var(--d-star)}',
    '#demo .demo-scatter{background:transparent;color:var(--d-bone);',
    'border:1px solid var(--d-line-strong);font:inherit;font-size:18px;cursor:pointer;',
    'min-height:58px;padding:16px 34px;transition:border-color .3s ease}',
    '#demo .demo-scatter:hover{border-color:var(--d-bone)}',
    /* result + record */
    '#demo .demo-result-h{margin:0;font-size:clamp(40px,6vw,76px);font-weight:540;',
    'letter-spacing:-.02em;line-height:1.02}',
    '#demo .demo-result-h em{font-family:var(--d-serif);font-style:italic;font-weight:400}',
    '#demo .demo-result-line{margin:20px 0 0;font-size:clamp(17px,2vw,20px);',
    'line-height:1.55;color:var(--d-muted);max-width:36em}',
    '#demo .demo-record{margin-top:clamp(32px,5vh,52px);border-top:1px solid var(--d-line);',
    'font-family:var(--d-mono);font-size:13.5px;line-height:1.6}',
    '#demo .demo-record div{display:grid;grid-template-columns:92px 1fr;gap:18px;',
    'padding:11px 0;border-bottom:1px solid var(--d-line)}',
    '#demo .demo-record time{color:var(--d-faint)}',
    '#demo .demo-again{margin-top:clamp(30px,4.6vh,48px)}',
    /* mobile */
    '@media (max-width:640px){',
    '#demo:not(.chapter){padding-left:20px;padding-right:20px}',
    '#demo .demo-job{grid-template-columns:44px 1fr;gap:16px}',
    '#demo .demo-job-arrow{display:none}',
    '#demo .demo-cluster{width:40px;height:44px;transform:scale(.78);transform-origin:left center}',
    '#demo .demo-paper{box-shadow:8px 8px 0 rgba(169,182,255,.16)}',
    '#demo .demo-actions{flex-direction:column;align-items:stretch}',
    '#demo .demo-approve,#demo .demo-scatter,#demo .demo-hold-btn{width:100%}',
    '#demo .demo-record div{grid-template-columns:74px 1fr;gap:12px}',
    '}',
    '@media (prefers-reduced-motion:reduce){',
    '#demo *,#demo *::before,#demo *::after{animation:none!important;transition:none!important}',
    '#demo .demo-paper{transform:none}',
    '#demo .demo-job:hover .demo-job-title,#demo .demo-job:hover .demo-job-arrow{transform:none}',
    '}'
  ].join('\n');

  if (section.getAttribute('data-demo-styles') !== 'external' &&
      !document.getElementById('settle-demo-styles')) {
    var style = document.createElement('style');
    style.id = 'settle-demo-styles';
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  /* ---------------------------------------------------------------- markup */

  function cluster() {
    return '<span class="demo-cluster" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>';
  }

  if (!section.querySelector('[data-demo-root]')) {
    section.setAttribute('aria-labelledby', 'demo-h');
    section.innerHTML =
      '<div class="demo-inner" data-demo-root>' +
        '<h2 class="demo-h" id="demo-h">Give it a job. Watch it <em>hold</em>.</h2>' +
        '<p class="demo-specimen">A specimen, run by you. The choices are real; ' +
        'the invoice isn’t. Pick a job and it will gather a plan, ask about the ' +
        'one thing it isn’t sure of, and then stop — because nothing sends until you say so.</p>' +
        '<p class="demo-status" aria-live="polite"><span class="dot" aria-hidden="true"></span>' +
        '<span data-demo-status>Three jobs are drifting. Pick one.</span></p>' +
        '<div class="demo-stage" data-demo-stage></div>' +
        '<noscript><p class="demo-specimen">The specimen needs JavaScript to run. ' +
        'The short version: it drafts, it holds, you decide, and only then does anything send.</p></noscript>' +
      '</div>';
  }

  var stage = section.querySelector('[data-demo-stage]');
  var statusEl = section.querySelector('[data-demo-status]');
  if (!stage) return;

  /* ----------------------------------------------------------------- state */

  var job = null, answer = null, originalDraft = '', record = [], timers = [];

  function later(fn, ms) {
    if (reduced.matches) { fn(); return; }
    timers.push(window.setTimeout(fn, ms));
  }
  function clearTimers() {
    timers.forEach(function (t) { window.clearTimeout(t); });
    timers = [];
  }
  function now() {
    var d = new Date();
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }
  function log(text) { record.push({ time: now(), text: text }); }

  function field(state) {
    section.setAttribute('data-demo-state', state);
    var f = window.SettleField;
    try {
      var fieldState = state === 'asking' ? 'gathering' : state;
      var opts = { source: 'demo', job: job ? job.id : null };
      if (state === 'holding' || state === 'asking') opts.duration = 2.2;
      if (state === 'scattered') opts.duration = 1.1;
      if (f && typeof f.setState === 'function') f.setState(fieldState, opts);
      else document.body.setAttribute('data-field-state', fieldState);
      if (f && typeof f.setHolding === 'function') {
        f.setHolding(state === 'holding' || state === 'asking');
      }
      if (state === 'settled' && f && typeof f.burst === 'function') f.burst();
    } catch (e) { /* field is decoration; the demo never depends on it */ }
    section.dispatchEvent(new CustomEvent('settle:demo', {
      bubbles: true,
      detail: { state: state, job: job ? job.id : null }
    }));
  }

  function setStatus(text) { if (statusEl) statusEl.textContent = text; }

  function focusHeading(sel) {
    var el = stage.querySelector(sel);
    if (el) el.focus({ preventScroll: false });
  }

  function esc(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
  }

  /* ----------------------------------------------------------------- views */

  function viewChoose() {
    clearTimers();
    job = null; answer = null; record = [];
    field('galaxy');
    setStatus('Three jobs are drifting. Pick one.');
    stage.innerHTML =
      '<ul class="demo-jobs">' + JOBS.map(function (j) {
        return '<li><button class="demo-job" type="button" data-job="' + j.id + '">' +
          cluster() +
          '<span><span class="demo-job-title">' + esc(j.title) + '</span>' +
          '<span class="demo-job-detail">' + esc(j.detail) + '</span></span>' +
          '<span class="demo-job-arrow" aria-hidden="true">→</span>' +
          '</button></li>';
      }).join('') + '</ul>';
    stage.querySelectorAll('[data-job]').forEach(function (btn) {
      btn.addEventListener('click', function () { startJob(btn.getAttribute('data-job')); });
    });
  }

  function startJob(id) {
    job = JOBS.filter(function (j) { return j.id === id; })[0];
    if (!job) return;
    record = [];
    log('You gave it a job: ' + job.title.toLowerCase() + '.');
    field('gathering');
    setStatus('Gathering a plan for: ' + job.title.toLowerCase() + '.');
    stage.innerHTML =
      '<div class="demo-work">' +
        '<h3 class="demo-work-h" tabindex="-1">' + esc(job.title) + '.</h3>' +
        '<ol class="demo-plan">' + job.plan.map(function (step) {
          return '<li><span class="p-dot" aria-hidden="true"></span><span>' + esc(step) + '</span></li>';
        }).join('') + '</ol>' +
        '<button class="demo-quiet" type="button" data-skip>Skip the gathering</button>' +
      '</div>';
    focusHeading('.demo-work-h');
    var items = stage.querySelectorAll('.demo-plan li');
    var done = false;
    function finishPlan() {
      if (done) return;
      done = true;
      clearTimers();
      items.forEach(function (li) { li.classList.add('is-checked'); });
      log('Plan gathered — ' + job.plan.length + ' steps, the last one is yours.');
      later(viewQuestion, reduced.matches ? 0 : 650);
    }
    items.forEach(function (li, i) {
      later(function () { li.classList.add('is-checked'); }, 420 * (i + 1));
    });
    later(finishPlan, 420 * items.length + 500);
    var skipBtn = stage.querySelector('[data-skip]');
    if (skipBtn) skipBtn.addEventListener('click', finishPlan);
  }

  function viewQuestion() {
    field('asking');
    setStatus('It stopped to ask. Asking is cheaper than apologising.');
    log('It asked a question instead of guessing.');
    stage.innerHTML =
      '<div class="demo-work">' +
        '<div class="demo-q-dot" aria-hidden="true"></div>' +
        '<h3 class="demo-question" tabindex="-1">' + esc(job.question) + '</h3>' +
        '<div class="demo-answers">' + job.answers.map(function (a) {
          return '<button class="demo-answer" type="button" data-answer="' + a.id + '">' +
            '<span>' + esc(a.text) + '</span><span aria-hidden="true">→</span></button>';
        }).join('') + '</div>' +
        '<button class="demo-quiet" type="button" data-restart>Choose a different job</button>' +
      '</div>';
    focusHeading('.demo-question');
    stage.querySelectorAll('[data-answer]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        answer = job.answers.filter(function (a) {
          return a.id === btn.getAttribute('data-answer');
        })[0];
        log('You answered: ' + answer.text);
        viewDraft();
      });
    });
    stage.querySelector('[data-restart]').addEventListener('click', viewChoose);
  }

  function paperHTML(draft) {
    return '<div class="demo-paper">' +
      '<div class="demo-paper-meta">To&nbsp;&nbsp;' + esc(draft.to) +
      '<br>Subject&nbsp;&nbsp;' + esc(draft.subject) + '</div>' +
      '<label for="demo-draft">The draft — edit anything</label>' +
      '<textarea id="demo-draft" rows="9">' + esc(draft.body) + '</textarea>' +
    '</div>';
  }

  function viewDraft() {
    var draft = job.drafts[answer.id];
    originalDraft = draft.body;
    field('gathering');
    setStatus('Drafted. It has not sent anything.');
    log('Draft written around your answer.');
    stage.innerHTML =
      '<div class="demo-work">' +
        '<h3 class="demo-work-h" tabindex="-1">Here is the draft.</h3>' +
        '<p class="demo-draft-note">Read it the way the person receiving it will. ' +
        'Change any wording you like — your edit is what will send, not its first attempt.</p>' +
        paperHTML(draft) +
        '<div class="demo-actions">' +
          '<button class="demo-hold-btn" type="button" data-hold>Hold it at the gate</button>' +
        '</div>' +
        '<button class="demo-quiet" type="button" data-restart>Choose a different job</button>' +
      '</div>';
    focusHeading('.demo-work-h');
    stage.querySelector('[data-hold]').addEventListener('click', viewGate);
    stage.querySelector('[data-restart]').addEventListener('click', viewChoose);
  }

  function currentDraftText() {
    var ta = stage.querySelector('#demo-draft');
    return ta ? ta.value : originalDraft;
  }

  function viewGate() {
    var draft = job.drafts[answer.id];
    var text = currentDraftText();
    field('holding');
    setStatus('Holding. It will wait as long as you need.');
    log('Held at the gate for your decision.');
    stage.innerHTML =
      '<div class="demo-work">' +
        paperHTML({ to: draft.to, subject: draft.subject, body: text }) +
        '<div class="demo-gate">' +
          '<h3 class="demo-gate-line" tabindex="-1"><span class="g-dot" aria-hidden="true"></span>' +
          '<span>Nothing sends until you say so.</span></h3>' +
          '<p class="demo-gate-note">Approve it and this job settles for $2. ' +
          'Scatter it and nothing sends, nothing is charged, and it will not ' +
          'try again unless you ask. You can still edit the wording above.</p>' +
          '<div class="demo-actions">' +
            '<button class="demo-approve" type="button" data-approve>Approve and send</button>' +
            '<button class="demo-scatter" type="button" data-scatter>Scatter it</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    focusHeading('.demo-gate-line');
    stage.querySelector('[data-approve]').addEventListener('click', function () { viewResult(true); });
    stage.querySelector('[data-scatter]').addEventListener('click', function () { viewResult(false); });
  }

  function viewResult(approved) {
    var edited = currentDraftText().trim() !== originalDraft.trim();
    if (edited) log('You edited the draft before deciding.');
    if (approved) {
      field('settled');
      setStatus('Settled. ' + job.receipt + ' is in the record.');
      log(job.sentLine);
      log('Settled — $2 charged, ' + job.receipt + '.');
    } else {
      field('scattered');
      setStatus('Scattered. No charge.');
      log('You scattered it. Nothing was sent.');
      log('No charge. It will not try again unless you ask.');
    }
    var recordHTML = record.map(function (r) {
      return '<div><time>' + r.time + '</time><span>' + esc(r.text) + '</span></div>';
    }).join('');
    stage.innerHTML =
      '<div class="demo-work">' +
        '<h3 class="demo-result-h" tabindex="-1">' +
          (approved ? 'That’s <em>settled</em>.' : 'Scattered. <em>No charge.</em>') +
        '</h3>' +
        '<p class="demo-result-line">' +
          (approved
            ? job.sentLine + ' One settled job, $2 — however many steps it took. ' +
              'The whole run is in the record below, including the question it asked you' +
              (edited ? ' and the wording you changed.' : '.')
            : 'Nothing sent, nothing charged. Scattering is a complete answer, ' +
              'and it is recorded like one — see the run below.') +
        '</p>' +
        '<div class="demo-record" aria-label="Run record for this specimen job">' + recordHTML + '</div>' +
        '<div class="demo-actions demo-again">' +
          '<button class="demo-hold-btn" type="button" data-again>Give it another job</button>' +
        '</div>' +
      '</div>';
    focusHeading('.demo-result-h');
    stage.querySelector('[data-again]').addEventListener('click', viewChoose);
  }

  viewChoose();
})();
