/* Ferro v3 — the run ledger (Act 2, builder B systems).
   The v1 streaming demo state machine, rebuilt in ledger form: four scripted
   runs, tool-call cards, a branching approval gate, a failure with retry,
   Stop, and aria-live announcements. No bubbles, no console chrome — rows on
   hairlines, state as a plain mono line.
   The static opening exchange in index.html is the no-JS content; on init it
   is cleared and re-entered as live ledger rows so nothing duplicates. */
(function () {
  "use strict";
  var chat = document.getElementById("chat");
  if (!chat) return;

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var stateLine = document.getElementById("demo-state");
  var stateText = document.getElementById("demo-state-text");
  var live = document.getElementById("demo-live");
  var runBtn = document.getElementById("demo-run");
  var stopBtn = document.getElementById("demo-stop");
  var form = document.getElementById("composer-form");
  var input = document.getElementById("composer-input");
  var rows = Array.prototype.slice.call(document.querySelectorAll("[data-scenario]"));
  var runId = 0;
  var busy = false;
  var pendingApproval = null; /* {cancel} while the gate is waiting */
  var planItems = []; /* current run's plan rows, ticked as steps land */
  var stats = null; /* per-run counters for the run record */
  var struckPlan = {}; /* plan index -> true; Ferro re-plans around it */
  var currentScenario = "invoice";
  var recordStack = null; /* prior run records, stacked like ingots */

  /* B-owned component styles for the new demo systems; C may override. */
  if (!document.getElementById("ferro-b-demo-style")) {
    var dst = document.createElement("style");
    dst.id = "ferro-b-demo-style";
    dst.textContent = [
      ".plan-list li{display:flex;align-items:baseline;gap:10px}",
      ".plan-list li .plan-text{flex:1}",
      ".plan-strike{background:none;border:0;color:var(--faint,rgba(236,231,223,.52));",
      " font:inherit;font-family:var(--mono,monospace);font-size:.875rem;min-width:44px;min-height:44px;",
      " margin:-12px -8px -12px 0;cursor:pointer;transition:color .15s,transform .12s}",
      ".plan-strike:hover{color:var(--heat,#ff5a1f)}",
      ".plan-strike:active{transform:translateY(2px)}",
      ".plan-list li.struck .plan-text{color:var(--faint,rgba(236,231,223,.52));",
      " text-decoration:line-through;text-decoration-color:var(--heat,#ff5a1f);text-decoration-thickness:2px}",
      ".plan-list li.struck::before{content:'—';color:var(--heat,#ff5a1f);border-color:var(--heat,#ff5a1f)}",
      ".plan-list li.just-ticked::before{animation:ferro-stamp .45s cubic-bezier(.25,.74,.22,.99)}",
      "@keyframes ferro-stamp{0%{transform:scale(1.35);background:var(--heat,#ff5a1f);color:#160a04}100%{transform:scale(1)}}",
      ".tool-card.land,.approval.land,.error-card.land{animation:ferro-land .38s cubic-bezier(.25,.74,.22,.99)}",
      "@keyframes ferro-land{0%{opacity:0;transform:translateY(-6px)}70%{transform:translateY(1px)}100%{opacity:1;transform:none}}",
      ".approval .scope{margin-top:14px;padding-top:14px;border-top:1px solid var(--line,rgba(236,231,223,.16));",
      " color:var(--ink,#ece7df);font-weight:600;max-width:58ch}",
      ".clarify-row{flex-direction:column;align-items:stretch}",
      ".clarify-btn{width:100%;justify-content:flex-start;text-align:left;padding:16px 20px;",
      " background:var(--sheet,#171514);box-shadow:0 3px 0 rgba(0,0,0,.55);",
      " transition:transform .12s cubic-bezier(.25,.74,.22,.99),box-shadow .12s,background .2s,color .2s}",
      ".clarify-btn:active{transform:translateY(3px);box-shadow:0 0 0 rgba(0,0,0,0)}",
      ".clarify-btn.chosen{background:var(--ink,#ece7df);color:#100f0e;border-color:var(--ink,#ece7df)}",
      ".clarify-btn.cooled{color:var(--faint,rgba(236,231,223,.52))}",
      ".btn{transition:transform .12s cubic-bezier(.25,.74,.22,.99),background .18s,border-color .18s}",
      ".btn:active:not(:disabled){transform:translateY(2px)}",
      ".scenario-row{transition:transform .12s cubic-bezier(.25,.74,.22,.99)}",
      ".scenario-row:active:not(:disabled){transform:translateY(2px)}",
      ".draft-diff{margin-top:16px;border:1px solid var(--line,rgba(236,231,223,.16));background:var(--ground,#100f0e)}",
      ".draft-diff .diff-cols{display:grid;grid-template-columns:1fr 1fr}",
      ".draft-diff .diff-col{padding:14px 16px;font-family:var(--mono,monospace);font-size:.8125rem;line-height:1.6;white-space:pre-wrap;word-break:break-word}",
      ".draft-diff .diff-col + .diff-col{border-left:1px solid var(--line,rgba(236,231,223,.16))}",
      ".draft-diff .diff-line{display:block;padding-left:12px;margin-left:-12px}",
      ".draft-diff .diff-line.changed{color:var(--ink,#ece7df);text-decoration:underline;text-decoration-color:var(--heat,#ff5a1f);text-decoration-thickness:2px;text-underline-offset:4px}",
      ".draft-diff .diff-line.gone{color:var(--faint,rgba(236,231,223,.52));text-decoration:line-through;text-decoration-color:var(--heat,#ff5a1f)}",
      "@media (max-width:760px){.draft-diff .diff-cols{grid-template-columns:1fr}",
      " .draft-diff .diff-col + .diff-col{border-left:0;border-top:1px solid var(--line,rgba(236,231,223,.16))}}",
      ".run-record{display:flex;flex-wrap:wrap;gap:10px 22px;align-items:baseline;",
      " background:var(--sheet,#171514);border:1px solid var(--line-strong,rgba(236,231,223,.34));",
      " padding:18px 20px;margin-top:4px}",
      ".run-record .record-line{flex:1;min-width:240px}",
      ".run-record .record-undo{background:none;border:0;padding:10px 2px;min-height:44px;color:var(--ink,#ece7df);",
      " font:inherit;font-family:var(--mono,monospace);font-size:.875rem;cursor:pointer;",
      " text-decoration:underline;text-underline-offset:5px;text-decoration-color:var(--line-strong,rgba(236,231,223,.34))}",
      ".run-record .record-undo:hover{text-decoration-color:var(--heat,#ff5a1f)}",
      ".run-record .record-undo:active{transform:translateY(2px)}",
      ".run-record .record-undo:disabled{color:var(--faint,rgba(236,231,223,.52));cursor:default;text-decoration:none}",
      ".record-stack{display:flex;flex-direction:column;gap:8px;max-width:820px}",
      ".record-stack:empty{display:none}",
      ".record-bar{display:flex;gap:18px;align-items:baseline;padding:10px 16px;",
      " background:var(--sheet,#171514);border:1px solid var(--line,rgba(236,231,223,.16));",
      " font-family:var(--mono,monospace);font-size:.8125rem;color:var(--muted,rgba(236,231,223,.68))}",
      ".record-bar::before{content:'';width:8px;height:8px;background:var(--ink,#ece7df);flex:none;align-self:center}",
      ".composer-hints{display:none;gap:8px 24px;flex-wrap:wrap;margin-top:12px}",
      ".composer-hints.show{display:flex}",
      ".composer-hint{background:none;border:0;padding:10px 2px;min-height:44px;color:var(--muted,rgba(236,231,223,.68));",
      " font:inherit;cursor:pointer;text-decoration:underline;text-underline-offset:5px;",
      " text-decoration-color:var(--line-strong,rgba(236,231,223,.34))}",
      ".composer-hint:hover{color:var(--ink,#ece7df);text-decoration-color:var(--heat,#ff5a1f)}",
      ".state-line[data-state='thinking']::before,.state-line[data-state='tool']::before,",
      ".state-line[data-state='answer']::before{animation:ferro-breathe 1.6s ease-in-out infinite}",
      ".state-line[data-state='waiting']::before{animation:ferro-breathe 1.1s ease-in-out infinite}",
      "@keyframes ferro-breathe{50%{opacity:.3}}",
      "@media (prefers-reduced-motion:reduce){.tool-card.land,.approval.land,.error-card.land,",
      " .plan-list li.just-ticked::before{animation:none}}"
    ].join("\n");
    document.head.appendChild(dst);
  }

  var SCENARIOS = {
    invoice: [
      { type: "user", text: "Check last week's supplier invoices against purchase orders. Flag anything over $500 that does not match." },
      { type: "think", label: "Reading the request, picking tools", ms: 900 },
      { type: "plan", items: ["List unpaid invoices from last week", "Match each against its purchase order", "Hold anything over $500 that does not match", "Draft a query for the mismatch — send nothing"] },
      { type: "tool", name: "invoices.list", args: "{\n  \"range\": \"2026-12-21..2026-12-27\",\n  \"status\": \"unpaid\"\n}", result: "14 invoices returned. Total $18,240.60.", ms: 1300, plan: 0 },
      { type: "tool", name: "orders.match", args: "{\n  \"tolerance\": 0.01,\n  \"flag_over\": 500\n}", result: "11 matched. 2 matched within tolerance. 1 mismatch: INV-2291.", ms: 1500, plan: 1 },
      { type: "agent", text: "Done. Thirteen of fourteen invoices match their purchase orders. One needs your eye: INV-2291 from Corvid Packaging bills $1,140 for 400 cartons, but PO-881 covers 320 cartons at the same unit price. The gap is $228. I have left it unpaid and drafted a query to the supplier. Nothing was sent.", plan: 2 },
      { type: "approval", title: "Approval needed", text: "Send the draft query to Corvid Packaging about INV-2291, and hold payment until they reply?", scope: "Sends 1 email to Corvid Packaging. Holds $1,140 until they reply. Nothing else changes.", undo: "recall the email", yes: "Approve and send", no: "Keep as draft",
        draft: "Hi Corvid team,\n\nChecking INV-2291 against PO-881: the invoice bills 400 cartons ($1,140), the purchase order covers 320 ($912). Could you confirm the extra 80 cartons, or reissue at $912?\n\nPayment is held until we sort it out.\n\nThanks,\nOps",
        onYes: "Sent. Payment on INV-2291 is held. I will check for a reply each morning and tell you when one lands.",
        onYesEdited: "Sent with your edit. Payment on INV-2291 is held, and the sent version is in the run log next to my draft.",
        onNo: "Kept as a draft in your outbox folder. INV-2291 stays unpaid and flagged.", plan: 3 }
    ],
    ticket: [
      { type: "user", text: "Triage the support inbox. Anything about billing goes to Priya, outages come to me straight away." },
      { type: "think", label: "Sorting by topic and urgency", ms: 900 },
      { type: "plan", items: ["Scan the unread support inbox", "Route billing to Priya, outages to you", "Draft replies for the rest — send nothing"] },
      { type: "tool", name: "inbox.scan", args: "{\n  \"folder\": \"support\",\n  \"unread_only\": true\n}", result: "23 unread. 6 billing, 2 outage reports, 15 general.", ms: 1400, plan: 0 },
      { type: "clarify", text: "Quick check before I route these: both outage reports mention the export job timing out, and both are from the same workspace. One incident, or keep them as two tickets?",
        options: [
          { label: "One incident", reply: "Merged into one incident, both reporters attached, and it is in your inbox now with the export job logs from overnight." },
          { label: "Keep them separate", reply: "Kept separate, both in your inbox now, each with the export job logs from overnight attached." }
        ] },
      { type: "tool", name: "tickets.route", args: "{\n  \"billing\": \"priya\",\n  \"outage\": \"owner\",\n  \"general\": \"queue\"\n}", result: "Routed 23 tickets. Draft replies written for 15 general tickets.", ms: 1300, plan: 1 },
      { type: "agent", text: "Triage complete. Six billing tickets are with Priya, with account history attached. Fifteen general tickets have draft replies waiting for a human to press send. Nothing was sent to a customer.", plan: 2 }
    ],
    report: [
      { type: "user", text: "Build the Monday ops report: orders shipped, refunds, and the three slowest suppliers." },
      { type: "think", label: "Planning the queries", ms: 800 },
      { type: "plan", items: ["Query shipments for the last 7 days", "Query refunds and top reasons", "Rank suppliers by lead time", "Write the report with queries attached"] },
      { type: "tool", name: "warehouse.query", args: "{\n  \"table\": \"shipments\",\n  \"window\": \"7d\"\n}", result: "1,284 orders shipped. Median dispatch 1.9 days.", ms: 1200, plan: 0 },
      { type: "tool", name: "warehouse.query", args: "{\n  \"table\": \"refunds\",\n  \"window\": \"7d\"\n}", result: "31 refunds, $2,406 total. Top reason: damaged in transit.", ms: 1200, plan: 1 },
      { type: "tool", name: "suppliers.rank", args: "{\n  \"by\": \"lead_time_days\",\n  \"limit\": 3\n}", result: "Slowest: Halloway Print 9.4d, Corvid Packaging 7.1d, North Pier 6.8d.", ms: 1100, plan: 2 },
      { type: "agent", text: "Report ready. Orders shipped: 1,284, up from 1,190 the week before. Refunds: 31 totalling $2,406, with damaged-in-transit the top reason for the third week running. Slowest suppliers by lead time: Halloway Print at 9.4 days, Corvid Packaging at 7.1, North Pier at 6.8. The full report is in your drive as ops-report-2026-12-28, with the queries attached so anyone can check the numbers.", plan: 3 }
    ],
    overdue: [
      { type: "user", text: "Chase the invoices that are past due. Polite first, and do not chase anyone who has already paid." },
      { type: "think", label: "Checking who is actually overdue", ms: 900 },
      { type: "plan", items: ["List invoices past their due date", "Cross-check payments received since", "Draft a polite reminder for each", "Send nothing without approval"] },
      { type: "tool", name: "receivables.overdue", args: "{\n  \"min_days\": 7,\n  \"include\": \"payments_since\"\n}", result: "4 past due. 1 paid yesterday. 3 still owing: $640, $1,205, $318.", ms: 1400, plan: 0 },
      { type: "tool", name: "drafts.write", args: "{\n  \"tone\": \"polite\",\n  \"attach\": \"invoice_copy\"\n}", result: "3 reminders drafted. North Pier Freight removed — paid 30 Dec.", ms: 1200, plan: 2 },
      { type: "agent", text: "Four invoices were past due, but North Pier Freight paid theirs yesterday, so I took them off the list before drafting anything. Three reminders are ready: Halloway Print at $1,205 (19 days), Brightline Studio at $640 (12 days), and a $318 balance from a first-time customer at 8 days. Each has the invoice attached and a payment link. Nothing sent yet.", plan: 1 },
      { type: "approval", title: "Approval needed", text: "Send the three polite reminders now? Anyone who pays gets no further chase.", scope: "Sends 3 reminders. Anyone who pays gets no further chase. Nothing else changes.", undo: "recall the reminders", yes: "Approve and send", no: "Keep as drafts",
        draft: "Hi Halloway team,\n\nA friendly nudge on invoice INV-2274 for $1,205, due 12 Dec. Copy attached, payment link below. If it is already on its way, ignore this.\n\nThanks,\nOps",
        onYes: "Sent all three. I will watch for payments and stop the chase the moment one lands. The next, firmer round would need your approval again.",
        onYesEdited: "Sent with your edit. I will watch for payments and stop the chase the moment one lands.",
        onNo: "Kept as drafts. The three balances stay flagged, and nobody was chased.", plan: 3 }
    ],
    failure: [
      { type: "user", text: "Sync the stock counts from the warehouse system into the shop." },
      { type: "think", label: "Checking the connection", ms: 800 },
      { type: "plan", items: ["Pull the stock delta from the warehouse", "Apply it to the shop counts", "Log every change"] },
      { type: "tool", name: "warehouse.stock", args: "{\n  \"location\": \"main\",\n  \"format\": \"delta\"\n}", result: "Request timed out after 30s. No counts changed.", ms: 1600, fail: true },
      { type: "error", title: "The warehouse system did not answer.",
        text: "Ferro retried twice, then stopped. Stock counts in the shop are unchanged, so nothing is half-synced. This usually clears on its own. You can retry now, or leave it and Ferro will try again at the next scheduled run.",
        retry: "failure-retry" }
    ],
    "failure-retry": [
      { type: "think", label: "Retrying the stock sync", ms: 800 },
      { type: "tool", name: "warehouse.stock", args: "{\n  \"location\": \"main\",\n  \"format\": \"delta\"\n}", result: "412 SKUs checked. 37 counts updated.", ms: 1300 },
      { type: "agent", text: "Sync complete. 412 SKUs checked, 37 counts updated in the shop. The largest change was carton tape, down 64 units after the weekend orders. No counts went negative, and the change log is attached to the run." }
    ]
  };

  function setState(state, label) {
    if (stateLine) stateLine.setAttribute("data-state", state);
    if (stateText) stateText.textContent = label;
  }
  function announce(text) { if (live) live.textContent = text; }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /* The ledger writes downward like a printer: follow it only while its foot
     is near the viewport. Scroll away and it stops chasing you. */
  function nearFoot() {
    var r = chat.getBoundingClientRect();
    return r.bottom < window.innerHeight + 240 && r.bottom > 0;
  }
  function follow(wasNear) {
    if (!wasNear) return;
    var r = chat.getBoundingClientRect();
    if (r.bottom > window.innerHeight - 24) {
      window.scrollBy({ top: r.bottom - (window.innerHeight - 24),
                        behavior: reduced ? "auto" : "smooth" });
    }
  }
  function append(node) {
    var wasNear = nearFoot();
    chat.appendChild(node);
    follow(wasNear);
    return node;
  }

  function addMsg(who, text) {
    var wrap = el("div", "msg " + (who === "You" ? "user" : "agent"));
    wrap.appendChild(el("div", "who", who));
    var bubble = el("div", "bubble", text || "");
    wrap.appendChild(bubble);
    append(wrap);
    return bubble;
  }
  function wait(ms, id) {
    return new Promise(function (resolve) {
      setTimeout(function () { resolve(id === runId); }, reduced ? Math.min(ms, 60) : ms);
    });
  }
  function streamInto(bubble, text, id) {
    return new Promise(function (resolve) {
      if (reduced) { bubble.textContent = text; resolve(id === runId); return; }
      var words = text.split(" ");
      var idx = 0;
      var caret = el("span", "stream-caret");
      caret.setAttribute("aria-hidden", "true");
      var step = function () {
        if (id !== runId) { caret.remove(); resolve(false); return; }
        idx += 1;
        bubble.textContent = words.slice(0, idx).join(" ");
        bubble.appendChild(caret);
        if (idx >= words.length) { caret.remove(); resolve(true); return; }
        var last = words[idx - 1];
        var delay = /[.!?]$/.test(last) ? 190 : (/,$/.test(last) ? 95 : 34);
        setTimeout(step, delay);
      };
      step();
    });
  }
  function addThinking(label) {
    var wrap = el("div", "msg agent");
    wrap.appendChild(el("div", "who", "Ferro"));
    var t = el("div", "thinking");
    t.appendChild(el("span", null, label));
    wrap.appendChild(t);
    append(wrap);
    return wrap;
  }
  function compactArgs(step) {
    try {
      var obj = JSON.parse(step.args);
      var parts = Object.keys(obj).map(function (k) {
        return k + "=" + (typeof obj[k] === "string" ? obj[k] : JSON.stringify(obj[k]));
      });
      return step.name + (parts.length ? "  " + parts.join("  ") : "");
    } catch (e) { return step.name; }
  }
  function addTool(step) {
    var card = el("div", "tool-card land");
    var head = el("div", "tool-head");
    head.appendChild(el("span", null, compactArgs(step)));
    var status = el("span", "tstatus running", "running");
    head.appendChild(status);
    card.appendChild(head);
    append(card);
    return { card: card, status: status };
  }
  function finishTool(tool, step) {
    var wasNear = nearFoot();
    tool.status.textContent = step.fail ? "failed" : ""; /* no "done" label: the result line says it */
    tool.status.className = "tstatus " + (step.fail ? "failed" : "done");
    tool.card.appendChild(el("div", "tool-result", step.result));
    follow(wasNear);
  }

  /* The plan, posted before Ferro touches a tool. Rows tick as steps land;
     the last row is usually the gate, and it only ticks after you decide. */
  var REPLAN = [
    "Skipping that step. The rest of the plan still stands, and the record will show the skip.",
    "Struck. I will work around it and flag anything it would have caught.",
    "Noted — that step is out. Everything downstream adjusts."
  ];
  function addPlan(step, id) {
    var wrap = el("div", "msg agent");
    wrap.appendChild(el("div", "who", "Ferro"));
    var box = el("div", "plan");
    var list = el("ol", "plan-list");
    struckPlan = {};
    planItems = step.items.map(function (item, index) {
      var li = el("li");
      li.appendChild(el("span", "plan-text", item));
      var strike = el("button", "plan-strike", "×");
      strike.type = "button";
      strike.setAttribute("aria-label", "Strike step " + (index + 1) + ": " + item);
      strike.addEventListener("click", function () {
        if (id !== runId || li.classList.contains("done") || li.classList.contains("struck")) return;
        li.classList.add("struck");
        struckPlan[index] = true;
        if (stats) stats.decisions = (stats.decisions || 0) + 1;
        var isGate = /send nothing|without approval|draft/i.test(item) &&
                     index === step.items.length - 1;
        var line = isGate
          ? "That one is the gate. It is not mine to skip — nothing leaves without you."
          : REPLAN[index % REPLAN.length];
        if (isGate) { li.classList.remove("struck"); delete struckPlan[index]; }
        var bubble = addMsg("Ferro", line);
        announce(line);
        strike.disabled = true;
      });
      li.appendChild(strike);
      list.appendChild(li);
      return li;
    });
    box.appendChild(list);
    wrap.appendChild(box);
    append(wrap);
  }
  function tickPlan(index) {
    if (index == null || !planItems[index]) return;
    if (planItems[index].classList.contains("struck")) return;
    planItems[index].classList.add("done", "just-ticked");
    setTimeout(function () {
      if (planItems[index]) planItems[index].classList.remove("just-ticked");
    }, 600);
  }

  /* A clarifying question mid-run: Ferro asks instead of guessing, and the
     branch is the visitor's. Same waiting state as the approval gate. */
  function addClarify(step, id) {
    return new Promise(function (resolve) {
      var bubble = addMsg("Ferro", "");
      streamInto(bubble, step.text, id).then(function (ok) {
        if (!ok || id !== runId) { resolve(false); return; }
        var row = el("div", "clarify-row");
        var buttons = step.options.map(function (opt) {
          var b = el("button", "btn clarify-btn", opt.label);
          b.type = "button";
          row.appendChild(b);
          return b;
        });
        append(row);
        setState("waiting", "Waiting for you");
        announce(step.text);
        buttons[0].focus({ preventScroll: true });
        pendingApproval = {
          id: id,
          cancel: function () {
            buttons.forEach(function (b) { b.disabled = true; });
            if (pendingApproval && pendingApproval.id === id) pendingApproval = null;
            resolve(false);
          }
        };
        step.options.forEach(function (opt, i) {
          buttons[i].addEventListener("click", function () {
            if (id !== runId) { resolve(false); return; }
            buttons.forEach(function (b, j) {
              b.disabled = true;
              b.classList.add(j === i ? "chosen" : "cooled");
            });
            row.setAttribute("data-chosen", opt.label);
            if (pendingApproval && pendingApproval.id === id) pendingApproval = null;
            setState("answer", "Answering");
            addMsg("You", opt.label);
            var reply = addMsg("Ferro", "");
            streamInto(reply, opt.reply, id).then(function (ok2) {
              if (ok2) announce(opt.reply);
              resolve(ok2);
            });
          });
        });
      });
    });
  }

  /* Line diff for the draft editor: changed lines carry a heat margin rule.
     Cast palette only — no red/green. */
  function diffLines(original, edited) {
    var a = original.split("\n"), b = edited.split("\n");
    var m = a.length, n = b.length, dp = [], i, j;
    for (i = 0; i <= m; i++) { dp.push(new Array(n + 1).fill(0)); }
    for (i = m - 1; i >= 0; i--) for (j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
    var left = [], right = [];
    i = 0; j = 0;
    while (i < m && j < n) {
      if (a[i] === b[j]) { left.push({ t: a[i], c: "" }); right.push({ t: b[j], c: "" }); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { left.push({ t: a[i], c: "gone" }); i++; }
      else { right.push({ t: b[j], c: "changed" }); j++; }
    }
    while (i < m) { left.push({ t: a[i], c: "gone" }); i++; }
    while (j < n) { right.push({ t: b[j], c: "changed" }); j++; }
    return { left: left, right: right };
  }
  function renderDiff(original, edited) {
    var d = diffLines(original, edited);
    var wrap = el("div", "draft-diff");
    var cols = el("div", "diff-cols");
    [d.left, d.right].forEach(function (lines) {
      var col = el("div", "diff-col");
      lines.forEach(function (line) {
        col.appendChild(el("span", "diff-line" + (line.c ? " " + line.c : ""), line.t || " "));
      });
      cols.appendChild(col);
    });
    wrap.appendChild(cols);
    return wrap;
  }

  /* The gate. The run genuinely waits here; the branch is the visitor's. */
  function addApproval(step, id) {
    return new Promise(function (resolve) {
      var card = el("div", "approval land");
      card.appendChild(el("strong", null, step.title));
      card.appendChild(el("p", null, step.text));
      if (step.scope) card.appendChild(el("p", "scope", step.scope));
      var row = el("div", "row");
      var yes = el("button", "btn btn-primary", step.yes);
      var no = el("button", "btn", step.no);
      yes.type = "button"; no.type = "button";
      row.appendChild(yes);
      var editBtn = null, editor = null;
      if (step.draft) {
        editBtn = el("button", "btn", "Edit the draft");
        editBtn.type = "button";
        row.appendChild(editBtn);
      }
      row.appendChild(no);
      card.appendChild(row);
      if (step.draft) {
        editor = el("div", "draft-editor");
        editor.hidden = true;
        var label = el("label", null, "The draft, exactly as it would send");
        var area = document.createElement("textarea");
        area.value = step.draft;
        area.setAttribute("aria-label", "Draft text");
        label.appendChild(area);
        editor.appendChild(label);
        var diffSlot = el("div", "diff-slot");
        editor.appendChild(diffSlot);
        var editRow = el("div", "row");
        var sendEdited = el("button", "btn btn-primary", "Send edited draft");
        var showDiff = el("button", "btn", "Show changes");
        var back = el("button", "btn", "Back");
        sendEdited.type = "button"; showDiff.type = "button"; back.type = "button";
        editRow.appendChild(sendEdited); editRow.appendChild(showDiff); editRow.appendChild(back);
        editor.appendChild(editRow);
        card.appendChild(editor);
        /* S1 fix: the editor sizes to the whole draft — sign-off never clips */
        function sizeEditor() {
          area.rows = area.value.split("\n").length + 2;
          area.style.height = "auto";
          area.style.height = (area.scrollHeight + 4) + "px";
        }
        area.addEventListener("input", sizeEditor);
        editBtn.addEventListener("click", function () {
          editor.hidden = false;
          row.style.display = "none"; /* one orange primary per view */
          sizeEditor();
          area.focus({ preventScroll: true });
          follow(nearFoot());
        });
        back.addEventListener("click", function () {
          editor.hidden = true;
          row.style.display = "";
          editBtn.focus({ preventScroll: true });
        });
        showDiff.addEventListener("click", function () {
          diffSlot.innerHTML = "";
          diffSlot.appendChild(renderDiff(step.draft, area.value));
          follow(nearFoot());
        });
        sendEdited.addEventListener("click", function () {
          var edited = area.value;
          editor.hidden = true;
          row.style.display = "none";
          if (stats) { stats.editedDraft = edited; stats.undoLabel = step.undo; }
          if (edited.trim() !== step.draft.trim()) {
            card.appendChild(renderDiff(step.draft, edited));
          }
          choose("approved", edited.trim() !== step.draft.trim()
            ? (step.onYesEdited || step.onYes) : step.onYes);
        });
      }
      append(card);
      setState("waiting", "Waiting for you");
      announce(step.title + ". " + step.text + (step.scope ? " " + step.scope : ""));
      yes.focus({ preventScroll: true });

      function settle() {
        yes.disabled = true; no.disabled = true;
        if (editBtn) editBtn.disabled = true;
        if (pendingApproval && pendingApproval.id === id) pendingApproval = null;
      }
      pendingApproval = {
        id: id,
        cancel: function () {
          settle();
          card.setAttribute("data-chosen", "stopped");
          resolve(false);
        }
      };
      function choose(which, text) {
        if (id !== runId) { settle(); resolve(false); return; }
        settle();
        card.setAttribute("data-chosen", which);
        if (which === "approved" && stats && !stats.undoLabel) stats.undoLabel = step.undo;
        if (which === "declined" && stats) stats.undoLabel = null;
        setState("answer", "Answered");
        var bubble = addMsg("Ferro", "");
        streamInto(bubble, text, id).then(function (ok) {
          if (ok) announce(text);
          resolve(ok);
        });
      }
      yes.addEventListener("click", function () { choose("approved", step.onYes); });
      no.addEventListener("click", function () { choose("declined", step.onNo); });
    });
  }

  function addError(step, id) {
    var card = el("div", "error-card land");
    card.setAttribute("role", "alert");
    card.appendChild(el("strong", null, step.title));
    card.appendChild(el("p", null, step.text));
    var retry = el("button", "btn", "Retry the sync");
    retry.type = "button";
    retry.addEventListener("click", function () {
      retry.disabled = true;
      card.setAttribute("data-chosen", "retried");
      runScenario(step.retry, false);
    });
    card.appendChild(retry);
    append(card);
    announce(step.title + " " + step.text);
    return id === runId;
  }

  function runSteps(steps, id) {
    var chain = Promise.resolve(true);
    steps.forEach(function (step) {
      chain = chain.then(function (alive) {
        if (!alive || id !== runId) return false;
        if (step.type === "user") {
          setState("idle", "") /* no idle label */;
          addMsg("You", step.text);
          return wait(420, id);
        }
        if (step.type === "think") {
          setState("thinking", "Thinking");
          if (stats) stats.simMs += step.ms;
          var t = addThinking(step.label);
          return wait(step.ms, id).then(function (ok) { t.remove(); return ok; });
        }
        if (step.type === "plan") {
          setState("thinking", "Planning");
          addPlan(step, id);
          return wait(1150, id); /* a beat to strike a step before tools run */
        }
        if (step.type === "clarify") {
          if (stats) stats.approvals += 1;
          return addClarify(step, id);
        }
        if (step.type === "tool") {
          if (step.plan != null && struckPlan[step.plan]) return wait(250, id);
          setState("tool", "Running " + step.name);
          if (stats) { stats.tools += 1; stats.simMs += step.ms; }
          var tool = addTool(step);
          return wait(step.ms, id).then(function (ok) {
            if (ok) { finishTool(tool, step); if (!step.fail) tickPlan(step.plan); }
            return ok;
          });
        }
        if (step.type === "agent") {
          setState("answer", "Answering");
          if (stats) stats.simMs += step.text.split(" ").length * 55;
          var bubble = addMsg("Ferro", "");
          return streamInto(bubble, step.text, id).then(function (ok) {
            if (ok) { announce(step.text); tickPlan(step.plan); }
            return ok;
          });
        }
        if (step.type === "approval") {
          if (stats) stats.approvals += 1;
          return addApproval(step, id).then(function (ok) {
            if (ok) tickPlan(step.plan);
            return ok;
          });
        }
        if (step.type === "error") {
          setState("error", "Needs attention");
          if (stats) stats.failed = true;
          return wait(250, id).then(function () { return addError(step, id); });
        }
        return true;
      });
    });
    return chain;
  }

  function setBusy(v) {
    busy = v;
    if (runBtn) runBtn.disabled = v;
    if (stopBtn) stopBtn.disabled = !v;
    rows.forEach(function (r) { r.disabled = v; });
  }
  function selectRow(name) {
    rows.forEach(function (r) {
      r.setAttribute("aria-pressed", String(r.getAttribute("data-scenario") === name));
    });
  }
  function runScenario(name, clear) {
    var steps = SCENARIOS[name];
    if (!steps) return;
    runId += 1;
    var id = runId;
    if (pendingApproval) pendingApproval.cancel();
    if (clear) {
      /* prior records stack like ingots above the ledger, never vanish */
      var prior = chat.querySelectorAll(".run-record");
      if (prior.length) {
        if (!recordStack) {
          recordStack = el("div", "record-stack");
          recordStack.setAttribute("aria-label", "Earlier run records");
          chat.parentNode.insertBefore(recordStack, chat);
        }
        prior.forEach(function (rec) {
          var bar = el("div", "record-bar",
            (rec.getAttribute("data-scenario") || "run") + " · " +
            (rec.getAttribute("data-line") || rec.textContent.trim()));
          recordStack.appendChild(bar);
        });
        while (recordStack.children.length > 4) recordStack.removeChild(recordStack.firstChild);
      }
      chat.innerHTML = "";
    }
    if (SCENARIOS[name] && rows.some(function (r) { return r.getAttribute("data-scenario") === name; })) {
      selectRow(name);
    }
    setBusy(true);
    planItems = [];
    struckPlan = {};
    if (SCENARIOS[name] && name !== "failure-retry") currentScenario = name;
    stats = { tools: 0, approvals: 0, decisions: 0, simMs: 0, failed: false, undoLabel: null, editedDraft: null };
    var runStats = stats;
    runSteps(steps, id).then(function (alive) {
      if (id !== runId) return;
      setBusy(false);
      if (alive && !runStats.failed) {
        /* the record as a cast plate: what ran, who decided, what it cost,
           and undo where the action is reversible */
        var secs = Math.max(4, Math.round(runStats.simMs / 1000));
        var hex = (0x8f3a + id * 7919).toString(16).slice(-4);
        var decisions = runStats.approvals + (runStats.decisions || 0);
        var line = "run " + hex + " · " + runStats.tools + " tool calls · " +
          decisions + (decisions === 1 ? " decision" : " decisions") +
          " by you · " + secs + "s · $0.40 · logged, checkable" +
          (runStats.editedDraft ? " · your edit kept" : "");
        var record = el("div", "run-record land");
        record.appendChild(el("span", "record-line", line));
        if (runStats.undoLabel) {
          var undo = el("button", "record-undo", "Undo: " + runStats.undoLabel);
          undo.type = "button";
          undo.addEventListener("click", function () {
            undo.disabled = true;
            undo.textContent = "recalled · draft restored";
            var note = addMsg("Ferro", "Recalled. The draft is back in your outbox, exactly as sent" +
              (runStats.editedDraft ? ", with your edit" : "") + ". The record shows both.");
            announce(note.textContent);
          });
          record.appendChild(undo);
        }
        record.setAttribute("data-scenario", currentScenario);
        record.setAttribute("data-line", line);
        append(record);
      }
      if (!stateLine || stateLine.getAttribute("data-state") !== "error") setState("idle", "") /* no idle label */;
    });
  }

  /* composer sentence completions: the three job words, no chips */
  if (form && input) {
    var hints = el("div", "composer-hints");
    [["the invoices", "Check the invoices against purchase orders"],
     ["the tickets", "Triage the support tickets"],
     ["the Monday report", "Build the Monday report"],
     ["what's overdue", "Chase what's overdue"]].forEach(function (pair) {
      var b = el("button", "composer-hint", "Ask for " + pair[0]);
      b.type = "button";
      b.addEventListener("click", function () {
        if (busy) return;
        input.value = pair[1];
        hints.classList.remove("show");
        form.dispatchEvent(new Event("submit", { cancelable: true }));
      });
      hints.appendChild(b);
    });
    form.parentNode.insertBefore(hints, form.nextSibling);
    input.addEventListener("focus", function () { hints.classList.add("show"); });
    input.addEventListener("blur", function () {
      setTimeout(function () { hints.classList.remove("show"); }, 180);
    });
  }

  rows.forEach(function (row) {
    row.addEventListener("click", function () {
      if (!busy) selectRow(row.getAttribute("data-scenario"));
    });
  });
  if (runBtn) runBtn.addEventListener("click", function () {
    var active = rows.filter(function (r) { return r.getAttribute("aria-pressed") === "true"; })[0];
    runScenario(active ? active.getAttribute("data-scenario") : "invoice", true);
  });
  if (stopBtn) stopBtn.addEventListener("click", function () {
    runId += 1;
    if (pendingApproval) pendingApproval.cancel();
    setBusy(false);
    setState("idle", "Stopped");
    addMsg("Ferro", "Stopped. Nothing was sent.");
    announce("Stopped. Nothing was sent.");
  });
  if (form) form.addEventListener("submit", function (e) {
    e.preventDefault();
    var text = input.value.trim();
    if (!text || busy) return;
    input.value = "";
    var lower = text.toLowerCase();
    if (lower.indexOf("invoice") >= 0) { runScenario("invoice", false); return; }
    if (lower.indexOf("ticket") >= 0 || lower.indexOf("inbox") >= 0) { runScenario("ticket", false); return; }
    if (lower.indexOf("report") >= 0) { runScenario("report", false); return; }
    if (lower.indexOf("overdue") >= 0 || lower.indexOf("chase") >= 0 || lower.indexOf("late") >= 0) { runScenario("overdue", false); return; }
    if (lower.indexOf("fail") >= 0 || lower.indexOf("sync") >= 0) { runScenario("failure", false); return; }
    runId += 1;
    var id = runId;
    setBusy(true);
    runSteps([
      { type: "user", text: text },
      { type: "think", label: "Working out what this needs", ms: 900 },
      { type: "agent", text: "This is a scripted demo, so Ferro cannot run that one for real here. In the product it would post a plan first, show you the tools it means to use, ask when something is ambiguous, and stop at the gate before anything leaves the building. Try one of the scenarios above: invoice checks, inbox triage, the Monday report, chasing what's overdue, or a sync that fails and recovers." }
    ], id).then(function () {
      if (id !== runId) return;
      setBusy(false);
      setState("idle", "") /* no idle label */;
    });
  });

  /* Opening state: replace the static no-JS rows with the same exchange as
     live ledger rows — one copy, never two. */
  chat.innerHTML = "";
  addMsg("You", "Morning. What needs my attention today?");
  addMsg("Ferro", "Two things. INV-2291 does not match its purchase order — billed $1,140, covered $912, gap $228 — and the export job timed out for one workspace twice overnight. Everything else ran clean. The invoice is held, unpaid, until you say otherwise.");
  setState("idle", "") /* no idle label */;
  if (stopBtn) stopBtn.disabled = true;
})();
