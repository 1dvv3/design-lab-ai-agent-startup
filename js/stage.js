/* Ferro v3 — document glue (builder B: job miniature + pour choreography). Owns: menu, waitlist form, billing toggle,
   typed command, and Act 1 scroll choreography.
   Drives the metal ONLY through the contract (js/metal.js, hard-stuff owned):
     FerroMetal.mount(stageEl, canvasEl)
     FerroMetal.setProgress(0..1)   scroll morph pool->sheet->gate->ingot
     FerroMetal.setVelocity(-1..1)  scroll velocity, decays internally
     FerroMetal.setGate(heldBool)   gate-beat strain state
   Pointer / heat / poke are handled inside metal.js.
   If metal.js is absent or mount fails, the static ingot SVG stays. */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  console.log("%cFERRO%c cast, not generated. The gate is the product.",
    "font-weight:700;letter-spacing:.14em", "");

  /* ---------- mobile menu ---------- */
  var menuBtn = $("#menu-btn"), nav = $("#main-nav");
  if (menuBtn && nav) {
    menuBtn.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      menuBtn.setAttribute("aria-expanded", String(open));
      menuBtn.textContent = open ? "Close" : "Menu";
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && nav.classList.contains("open")) {
        nav.classList.remove("open");
        menuBtn.setAttribute("aria-expanded", "false");
        menuBtn.textContent = "Menu";
        menuBtn.focus();
      }
    });
    nav.addEventListener("click", function (e) {
      if (e.target.closest("a")) {
        nav.classList.remove("open");
        menuBtn.setAttribute("aria-expanded", "false");
        menuBtn.textContent = "Menu";
      }
    });
  }

  /* ---------- pricing billing toggle ---------- */
  var billBtns = $$("[data-billing]");
  if (billBtns.length) {
    var setBilling = function (mode) {
      billBtns.forEach(function (b) {
        b.setAttribute("aria-pressed", String(b.getAttribute("data-billing") === mode));
      });
      $$("[data-monthly]").forEach(function (el) {
        el.textContent = mode === "annual" ? el.getAttribute("data-annual") : el.getAttribute("data-monthly");
      });
      $$("[data-note-monthly]").forEach(function (el) {
        el.textContent = mode === "annual" ? el.getAttribute("data-note-annual") : el.getAttribute("data-note-monthly");
      });
    };
    billBtns.forEach(function (b) {
      b.addEventListener("click", function () { setBilling(b.getAttribute("data-billing")); });
    });
  }

  /* ---------- waitlist form (front-end only) ---------- */
  var wl = $("#waitlist-form");
  if (wl) {
    var success = $("#waitlist-success");
    function fieldError(input, message) {
      var field = input.closest(".field");
      if (!field) return;
      field.classList.toggle("has-error", Boolean(message));
      input.setAttribute("aria-invalid", String(Boolean(message)));
      var err = $(".field-error", field);
      if (err) err.textContent = message || "";
    }
    function validate() {
      var checks = [
        [$("#wl-name"), $("#wl-name").value.trim().length >= 2 ? "" : "Add your name so the invite has someone to address."],
        [$("#wl-email"), /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test($("#wl-email").value.trim()) ? "" : "That email looks incomplete. Check for a missing @ or domain."],
        [$("#wl-company"), $("#wl-company").value.trim().length >= 2 ? "" : "Add the company or team name."],
        [$("#wl-size"), $("#wl-size").value ? "" : "Pick a team size. It decides which onboarding batch you join."]
      ];
      var firstBad = null;
      checks.forEach(function (pair) {
        fieldError(pair[0], pair[1]);
        if (pair[1] && !firstBad) firstBad = pair[0];
      });
      if (firstBad) firstBad.focus();
      return !firstBad;
    }
    ["wl-name", "wl-email", "wl-company", "wl-size"].forEach(function (id) {
      var input = document.getElementById(id);
      if (input) input.addEventListener("input", function () { fieldError(input, ""); });
    });
    wl.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!validate()) return;
      var email = $("#wl-email").value.trim();
      var name = $("#wl-name").value.trim().split(" ")[0];
      var queue = 1200 + (email.length * 37) % 480;
      try { localStorage.setItem("ferro-waitlist", JSON.stringify({ email: email, queue: queue })); } catch (err) {}
      wl.hidden = true;
      if (success) {
        success.classList.add("show");
        var n = $("#success-name"); if (n) n.textContent = name;
        var q = $("#success-queue"); if (q) q.textContent = "#" + queue.toLocaleString("en-AU");
        var em = $("#success-email"); if (em) em.textContent = email;
        success.setAttribute("tabindex", "-1");
        success.focus({ preventScroll: false });
      }
    });
    var again = $("#waitlist-again");
    if (again) again.addEventListener("click", function () {
      success.classList.remove("show");
      wl.hidden = false;
      wl.reset();
      $("#wl-name").focus();
    });
  }

  /* ---------- typed command: typed once when the ledger arrives ---------- */
  var typed = $("#typed-cmd");
  if (typed && !reduced && "IntersectionObserver" in window) {
    var cmd = typed.getAttribute("data-cmd") || typed.textContent;
    typed.textContent = "";
    var io = new IntersectionObserver(function (entries) {
      if (!entries[0].isIntersecting) return;
      io.disconnect();
      var i = 0;
      (function step() {
        i += 1;
        typed.textContent = cmd.slice(0, i);
        if (i < cmd.length) setTimeout(step, 26);
      })();
    }, { threshold: 0.6 });
    io.observe(typed);
  }

  /* ---------- Act 1: the pour + hero job miniature (v3, builder B) ----------
     Metal contract: mount / setProgress / setVelocity / setGate /
     setJobPattern / setStrain / setWarmth / onSettled. Job phases advance
     when the metal settles (not on the wall clock), the held state persists
     until the visitor sends it, keeps it held, picks another job, or
     scrolls into the pour. Evidence actions use C's #hero-send / #hero-keep
     when present; otherwise B creates them inside the evidence plate. */
  var pour = $("#pour"), stage = $("#stage"), canvas = $("#metal");
  if (!pour || !stage || !canvas) return;

  /* B-owned component styles (hero actions); C's stylesheet may override. */
  if (!document.getElementById("ferro-b-stage-style")) {
    var st = document.createElement("style");
    st.id = "ferro-b-stage-style";
    st.textContent = [
      ".hero-actions{display:inline-flex;gap:22px;margin-left:auto;align-items:baseline}",
      ".hero-action{background:none;border:0;padding:10px 2px;min-height:44px;color:var(--ink,#ece7df);",
      " font:inherit;font-family:var(--mono,monospace);font-size:.875rem;cursor:pointer;",
      " text-decoration:underline;text-underline-offset:5px;text-decoration-color:var(--line-strong,rgba(236,231,223,.34));",
      " transition:transform .12s cubic-bezier(.25,.74,.22,.99),text-decoration-color .18s}",
      ".hero-action:hover{text-decoration-color:var(--heat,#ff5a1f)}",
      ".hero-action:active{transform:translateY(2px)}",
      "#hero-send{color:var(--heat,#ff5a1f);text-decoration-color:var(--heat,#ff5a1f);font-weight:500}",
      ".hero-actions[hidden]{display:none}"
    ].join("\n");
    document.head.appendChild(st);
  }

  var metal = (typeof window.FerroMetal === "object" && window.FerroMetal) || null;
  var mounted = false;
  function mountMetal() {
    if (!metal || mounted || reduced) return; /* reduced: generated stills carry it */
    try {
      var result = metal.mount(stage, canvas, {
        onReady: function () { mounted = true; kick(); },
        onFallback: function () { mounted = false; }
      });
      if (!result) return;
      mounted = true;
    } catch (err) { /* static still stays */ }
  }
  if ("requestIdleCallback" in window) requestIdleCallback(mountMetal, { timeout: 1200 });
  else setTimeout(mountMetal, 200);

  /* ---------- hero: hand it a job — the complete miniature loop ---------- */
  var JOBS = {
    invoices: {
      pattern: 0,
      working: "reading 14 invoices against purchase orders",
      found: "13 matched · 1 does not",
      evidence: "INV-2291 · billed $1,140 · PO-881 covers $912 · gap $228 · held",
      sent: "INV-2291 · query sent to Corvid Packaging · $1,140 held · record kept",
      kept: "INV-2291 · query kept as draft · gap $228 · still held"
    },
    tickets: {
      pattern: 1,
      working: "reading 23 unread tickets",
      found: "6 billing · 2 outage reports · 15 replies drafted",
      evidence: "2 outage reports · same workspace · replies drafted, unsent · held",
      sent: "2 outage reports · replies sent · record kept",
      kept: "2 outage reports · replies kept as drafts · still held"
    },
    report: {
      pattern: 2,
      working: "querying shipments, refunds, supplier lead times",
      found: "1,284 shipped · 31 refunds · slowest: Halloway Print, 9.4 days",
      evidence: "Monday report drafted · queries attached · not sent · held",
      sent: "Monday report sent · queries attached · record kept",
      kept: "Monday report kept as draft · queries attached · still held"
    }
  };
  var jobBtns = $$(".job[data-job]");
  var heroEvidence = $("#hero-evidence");
  var heroStatus = $("#hero-status");
  var evidencePlate = heroEvidence ? heroEvidence.closest(".evidence") : null;

  /* send / keep-held actions: C's ids if present, else create in the plate */
  var sendBtn = $("#hero-send"), keepBtn = $("#hero-keep"), actionsWrap = null;
  if ((!sendBtn || !keepBtn) && evidencePlate) {
    actionsWrap = document.createElement("span");
    actionsWrap.className = "hero-actions";
    actionsWrap.hidden = true;
    sendBtn = document.createElement("button");
    sendBtn.type = "button"; sendBtn.id = "hero-send";
    sendBtn.className = "hero-action"; sendBtn.textContent = "send it";
    keepBtn = document.createElement("button");
    keepBtn.type = "button"; keepBtn.id = "hero-keep";
    keepBtn.className = "hero-action"; keepBtn.textContent = "keep it held";
    actionsWrap.appendChild(sendBtn);
    actionsWrap.appendChild(keepBtn);
    evidencePlate.appendChild(actionsWrap);
  } else if (sendBtn) {
    actionsWrap = sendBtn.closest(".hero-actions") || sendBtn.parentElement;
  }
  function showActions(show) {
    if (actionsWrap && actionsWrap.classList.contains("hero-actions")) {
      actionsWrap.hidden = !show;
    }
    if (sendBtn) sendBtn.hidden = !show;
    if (keepBtn) keepBtn.hidden = !show;
    if (show && sendBtn && document.activeElement &&
        document.activeElement.classList.contains("job")) {
      /* keep focus where the visitor is; actions are next in tab order */
    }
  }
  showActions(false);

  var jobPhase = "idle"; /* idle | gathering | to-gate | held | sending | keeping */
  var jobToken = 0;
  var currentJob = null;

  function setJobPressed(name) {
    jobBtns.forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.getAttribute("data-job") === name));
    });
  }
  function setJobButtonsEnabled(enabled) {
    jobBtns.forEach(function (b) { b.disabled = !enabled; });
  }
  function setStatus(text) {
    if (heroStatus) heroStatus.textContent = text || "";
  }
  function setEvidence(text) {
    if (heroEvidence) heroEvidence.textContent = text;
  }

  /* Resolve when the metal settles at target (min dwell honoured), with a
     hard timeout so a slow phone can never wedge the miniature. */
  function waitSettled(target, minMs, maxMs, token) {
    return new Promise(function (resolve) {
      var done = false, settledAt = null, started = performance.now();
      function finish() {
        if (done) return;
        done = true;
        if (off) off();
        resolve(token === jobToken);
      }
      var off = null;
      if (mounted && metal.onSettled && !reduced) {
        off = metal.onSettled(function (p) {
          if (Math.abs(p - target) < 0.01) settledAt = performance.now();
        });
      } else {
        settledAt = started;
      }
      (function poll() {
        if (done) return;
        var now = performance.now();
        if (token !== jobToken) { finish(); return; }
        var state = mounted && metal.state ? metal.state() : null;
        if (!settledAt && state && state.settled &&
            Math.abs(state.progress - target) < 0.01) settledAt = now;
        if (settledAt && now - started >= minMs) { finish(); return; }
        if (now - started >= maxMs) { finish(); return; }
        setTimeout(poll, 60);
      })();
    });
  }
  function delay(ms, token) {
    return new Promise(function (resolve) {
      setTimeout(function () { resolve(token === jobToken); }, reduced ? 0 : ms);
    });
  }

  function runJob(name) {
    var job = JOBS[name];
    if (!job) return;
    if (jobPhase === "gathering" || jobPhase === "to-gate" ||
        jobPhase === "sending" || jobPhase === "keeping") return;
    jobToken += 1;
    var token = jobToken;
    currentJob = name;
    setJobPressed(name);
    showActions(false);
    if (mounted && metal.setJobPattern) metal.setJobPattern(job.pattern);
    if (reduced || !mounted) {
      /* instant state swap, same choice offered */
      jobPhase = "held";
      setEvidence(job.evidence);
      setStatus("waiting for you");
      showActions(true);
      if (mounted) { metal.setProgress(2 / 3); metal.setGate(true); }
      return;
    }
    jobPhase = "gathering";
    setJobButtonsEnabled(false);
    setStatus(job.working);
    if (metal.setWarmth) metal.setWarmth(0.08);
    metal.setGate(true);
    metal.setProgress(1 / 3);
    waitSettled(1 / 3, 850, 3200, token).then(function (alive) {
      if (!alive) return false;
      setStatus(job.found);
      setEvidence(job.evidence);
      return delay(650, token);
    }).then(function (alive) {
      if (!alive) return false;
      jobPhase = "to-gate";
      setStatus("waiting for you");
      metal.setProgress(2 / 3);
      return waitSettled(2 / 3, 800, 3200, token);
    }).then(function (alive) {
      if (!alive) return;
      /* held: persists until send / keep / other job / scroll */
      jobPhase = "held";
      setStatus("waiting for you");
      showActions(true);
      setJobButtonsEnabled(true);
    });
  }

  function finishJob(sent) {
    if (jobPhase !== "held" || !currentJob) return;
    var job = JOBS[currentJob];
    jobToken += 1;
    var token = jobToken;
    showActions(false);
    setJobButtonsEnabled(false);
    if (reduced || !mounted) {
      jobPhase = "idle";
      setEvidence(sent ? job.sent : job.kept);
      setStatus("");
      if (mounted) { metal.setGate(!sent); metal.setProgress(0); }
      setJobButtonsEnabled(true);
      return;
    }
    if (sent) {
      jobPhase = "sending";
      setStatus("sending");
      metal.setGate(false); /* squeeze through the gap, satellites shed */
      if (metal.setWarmth) metal.setWarmth(0.05);
      delay(650, token).then(function (alive) {
        if (!alive) return false;
        metal.setProgress(1); /* ingot flash: the record */
        setEvidence(job.sent);
        return waitSettled(1, 700, 3000, token);
      }).then(function (alive) {
        if (!alive) return false;
        metal.setProgress(0);
        if (metal.setWarmth) metal.setWarmth(0);
        return waitSettled(0, 600, 3000, token);
      }).then(function (alive) {
        if (!alive) return;
        jobPhase = "idle";
        setStatus("");
        setJobButtonsEnabled(true);
      });
    } else {
      jobPhase = "keeping";
      setStatus("kept held");
      setEvidence(job.kept);
      if (metal.setWarmth) metal.setWarmth(0);
      metal.setProgress(0); /* melts back, still holding it */
      waitSettled(0, 700, 3000, token).then(function (alive) {
        if (!alive) return;
        jobPhase = "idle";
        setStatus("");
        setJobButtonsEnabled(true);
      });
    }
  }

  function cancelJob() {
    if (jobPhase === "idle") return;
    jobToken += 1;
    jobPhase = "idle";
    showActions(false);
    setStatus("");
    setJobButtonsEnabled(true);
    if (mounted && metal.setWarmth) metal.setWarmth(0);
  }

  jobBtns.forEach(function (b) {
    b.addEventListener("click", function () { runJob(b.getAttribute("data-job")); });
  });
  if (sendBtn) sendBtn.addEventListener("click", function () { finishJob(true); });
  if (keepBtn) keepBtn.addEventListener("click", function () { finishJob(false); });

  if (reduced) return; /* stacked beats, generated stills, identical content */

  /* ---------- pour choreography: catch-points + gate rubber-band ---------- */
  document.documentElement.classList.add("pour-live");
  var beats = $$(".beat", pour);
  var target = 0, shown = 0, lastScrollY = window.scrollY, velocity = 0;
  var activeBeat = 1, gateHeld = null, rafId = null, lastFrame = 0;
  var strain = 0;

  /* Sticky catch mapping: derivative dips at each beat centre (dwell),
     rises between beats; extra rubber-band resistance leaving the gate —
     progress lags, strain rises, then it releases through. */
  function catchMap(t) {
    var p = t - 0.028 * Math.sin(6 * Math.PI * t);
    if (t > 0.60 && t < 0.80) {
      p -= 0.038 * Math.sin(Math.PI * (t - 0.60) / 0.20);
    }
    return Math.min(1, Math.max(0, p));
  }

  function readTarget() {
    var rect = pour.getBoundingClientRect();
    var runway = rect.height - window.innerHeight;
    var raw = runway > 0 ? Math.min(1, Math.max(0, -rect.top / runway)) : 0;
    target = catchMap(raw);
    var dy = window.scrollY - lastScrollY;
    lastScrollY = window.scrollY;
    velocity = Math.max(-1, Math.min(1, dy / 90));
    if (window.scrollY > 40 && jobPhase !== "idle") cancelJob();
    return raw;
  }
  function apply(now) {
    var dt = lastFrame ? Math.min(0.1, (now - lastFrame) / 1000) : 1 / 60;
    lastFrame = now;
    shown += (target - shown) * (1 - Math.exp(-dt * 9));
    if (Math.abs(target - shown) < 0.0004) shown = target;
    velocity *= Math.exp(-dt * 5);
    /* gate strain: pushing against the held gate strains the metal */
    var inGate = shown > 0.52 && shown < 0.82;
    var strainTarget = inGate ? Math.min(1, Math.abs(velocity) * 1.6 + 0.25) : 0;
    strain += (strainTarget - strain) * (1 - Math.exp(-dt * 6));
    if (mounted && jobPhase === "idle") {
      if (window.scrollY > 40 && metal.setJobPattern) metal.setJobPattern(0);
      metal.setProgress(shown);
      if (Math.abs(velocity) > 0.001) metal.setVelocity(velocity);
      if (metal.setStrain) metal.setStrain(strain);
    }
    /* beat composition hooks for C: width widens as the metal gathers */
    var bt = shown * 3;
    var gather = 1 - Math.abs((bt % 1) - 0.5) * 2; /* 1 at beat centres */
    pour.style.setProperty("--beat-wdth", String(Math.round(112 + 13 * gather)) + "%");
    pour.style.setProperty("--pour-progress", shown.toFixed(4));
    var beat = shown < 0.20 ? 1 : (shown < 0.50 ? 2 : (shown < 0.80 ? 3 : 4));
    if (beat !== activeBeat) {
      activeBeat = beat;
      pour.setAttribute("data-beat", String(beat));
      beats.forEach(function (b) {
        b.setAttribute("data-active", String(Number(b.getAttribute("data-beat")) === beat));
      });
    }
    var held = shown >= 0.52 && shown <= 0.82;
    if (held !== gateHeld) {
      gateHeld = held;
      pour.setAttribute("data-gate", held ? "held" : "open");
      if (mounted && jobPhase === "idle") metal.setGate(held);
    }
    if (shown !== target || Math.abs(velocity) > 0.001 || strain > 0.01) {
      rafId = requestAnimationFrame(apply);
    } else {
      rafId = null;
      lastFrame = 0;
    }
  }
  function kick() {
    readTarget();
    if (rafId === null) rafId = requestAnimationFrame(apply);
  }
  window.addEventListener("scroll", kick, { passive: true });
  window.addEventListener("resize", kick);
  kick();
})();
