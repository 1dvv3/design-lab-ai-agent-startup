/* Ferro v2 — the run ledger (Act 2).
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

  var SCENARIOS = {
    invoice: [
      { type: "user", text: "Check last week's supplier invoices against purchase orders. Flag anything over $500 that does not match." },
      { type: "think", label: "Reading the request, picking tools", ms: 900 },
      { type: "plan", items: ["List unpaid invoices from last week", "Match each against its purchase order", "Hold anything over $500 that does not match", "Draft a query for the mismatch — send nothing"] },
      { type: "tool", name: "invoices.list", args: "{\n  \"range\": \"2026-12-21..2026-12-27\",\n  \"status\": \"unpaid\"\n}", result: "14 invoices returned. Total $18,240.60.", ms: 1300, plan: 0 },
      { type: "tool", name: "orders.match", args: "{\n  \"tolerance\": 0.01,\n  \"flag_over\": 500\n}", result: "11 matched. 2 matched within tolerance. 1 mismatch: INV-2291.", ms: 1500, plan: 1 },
      { type: "agent", text: "Done. Thirteen of fourteen invoices match their purchase orders. One needs your eye: INV-2291 from Corvid Packaging bills $1,140 for 400 cartons, but PO-881 covers 320 cartons at the same unit price. The gap is $228. I have left it unpaid and drafted a query to the supplier. Nothing was sent.", plan: 2 },
      { type: "approval", title: "Approval needed", text: "Send the draft query to Corvid Packaging about INV-2291, and hold payment until they reply?", yes: "Approve and send", no: "Keep as draft",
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
      { type: "approval", title: "Approval needed", text: "Send the three polite reminders now? Anyone who pays gets no further chase.", yes: "Approve and send", no: "Keep as drafts",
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
  function addTool(step) {
    var card = el("div", "tool-card");
    var head = el("div", "tool-head");
    head.appendChild(el("span", null, "tool · " + step.name));
    var status = el("span", "tstatus running", "running");
    head.appendChild(status);
    card.appendChild(head);
    card.appendChild(el("div", "tool-body", step.args));
    append(card);
    return { card: card, status: status };
  }
  function finishTool(tool, step) {
    var wasNear = nearFoot();
    tool.status.textContent = step.fail ? "failed" : "done";
    tool.status.className = "tstatus " + (step.fail ? "failed" : "done");
    tool.card.appendChild(el("div", "tool-result", step.result));
    follow(wasNear);
  }

  /* The plan, posted before Ferro touches a tool. Rows tick as steps land;
     the last row is usually the gate, and it only ticks after you decide. */
  function addPlan(step) {
    var wrap = el("div", "msg agent");
    wrap.appendChild(el("div", "who", "Ferro"));
    var box = el("div", "plan");
    box.appendChild(el("p", "plan-head", "Plan"));
    var list = el("ol", "plan-list");
    planItems = step.items.map(function (item) {
      var li = el("li", null, item);
      list.appendChild(li);
      return li;
    });
    box.appendChild(list);
    wrap.appendChild(box);
    append(wrap);
  }
  function tickPlan(index) {
    if (index == null || !planItems[index]) return;
    planItems[index].classList.add("done");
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
          var b = el("button", "btn", opt.label);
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
            buttons.forEach(function (b) { b.disabled = true; });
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

  /* The gate. The run genuinely waits here; the branch is the visitor's. */
  function addApproval(step, id) {
    return new Promise(function (resolve) {
      var card = el("div", "approval");
      card.appendChild(el("strong", null, step.title));
      card.appendChild(el("p", null, step.text));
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
        area.rows = 9;
        area.setAttribute("aria-label", "Draft text");
        label.appendChild(area);
        editor.appendChild(label);
        var editRow = el("div", "row");
        var sendEdited = el("button", "btn btn-primary", "Send edited draft");
        var back = el("button", "btn", "Back");
        sendEdited.type = "button"; back.type = "button";
        editRow.appendChild(sendEdited); editRow.appendChild(back);
        editor.appendChild(editRow);
        card.appendChild(editor);
        editBtn.addEventListener("click", function () {
          editor.hidden = false;
          row.hidden = true;
          area.focus({ preventScroll: true });
          follow(nearFoot());
        });
        back.addEventListener("click", function () {
          editor.hidden = true;
          row.hidden = false;
          editBtn.focus({ preventScroll: true });
        });
        sendEdited.addEventListener("click", function () {
          editor.hidden = true;
          choose("approved", step.onYesEdited || step.onYes);
        });
      }
      append(card);
      setState("waiting", "Waiting for you");
      announce(step.title + ". " + step.text);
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
    var card = el("div", "error-card");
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
          setState("idle", "Idle");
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
          addPlan(step);
          return wait(650, id);
        }
        if (step.type === "clarify") {
          if (stats) stats.approvals += 1;
          return addClarify(step, id);
        }
        if (step.type === "tool") {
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
    if (clear) chat.innerHTML = "";
    if (SCENARIOS[name] && rows.some(function (r) { return r.getAttribute("data-scenario") === name; })) {
      selectRow(name);
    }
    setBusy(true);
    planItems = [];
    stats = { tools: 0, approvals: 0, simMs: 0, failed: false };
    var runStats = stats;
    runSteps(steps, id).then(function (alive) {
      if (id !== runId) return;
      setBusy(false);
      if (alive && !runStats.failed) {
        /* the record the ingot promised: what ran, who decided, what it cost */
        var secs = Math.max(4, Math.round(runStats.simMs / 1000));
        var hex = (0x8f3a + id * 7919).toString(16).slice(-4);
        var record = el("p", "run-record",
          "run " + hex + " · " + runStats.tools + " tool calls · " +
          runStats.approvals + (runStats.approvals === 1 ? " decision" : " decisions") +
          " by you · " + secs + "s · $0.40 · logged, checkable");
        append(record);
      }
      if (!stateLine || stateLine.getAttribute("data-state") !== "error") setState("idle", "Idle");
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
    addMsg("Ferro", "Stopped. Nothing further will run from that request.");
    announce("Stopped. Nothing further will run from that request.");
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
      setState("idle", "Idle");
    });
  });

  /* Opening state: replace the static no-JS rows with the same exchange as
     live ledger rows — one copy, never two. */
  chat.innerHTML = "";
  addMsg("You", "Morning. What needs my attention today?");
  addMsg("Ferro", "Two things. INV-2291 does not match its purchase order — billed $1,140, covered $912, gap $228 — and the export job timed out for one workspace twice overnight. Everything else ran clean. The invoice is held, unpaid, until you say otherwise.");
  setState("idle", "Idle");
  if (stopBtn) stopBtn.disabled = true;
})();
