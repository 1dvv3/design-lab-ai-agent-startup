/* Ferro v2 — document glue. Owns: menu, waitlist form, billing toggle,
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

  /* ---------- Act 1: the pour ---------- */
  var pour = $("#pour"), stage = $("#stage"), canvas = $("#metal");
  if (!pour || !stage || !canvas) return;

  var metal = (typeof window.FerroMetal === "object" && window.FerroMetal) || null;
  var mounted = false;
  function mountMetal() {
    if (!metal || mounted || reduced) return;
    try {
      /* metal.js adds .metal-ready to the stage after its first frame and
         .no-webgl on fallback; the still retires on that signal, not a timer. */
      var result = metal.mount(stage, canvas, {
        onReady: function () { mounted = true; kick(); },
        onFallback: function () { mounted = false; }
      });
      if (!result) return; /* no canvas: static ingot stays */
      mounted = true; /* contract calls are safe pre-ready; progress applies on first frame */
    } catch (err) { /* static ingot stays */ }
  }
  if ("requestIdleCallback" in window) requestIdleCallback(mountMetal, { timeout: 1200 });
  else setTimeout(mountMetal, 200);

  if (reduced) return; /* stacked beats, static ingot, identical content */

  document.documentElement.classList.add("pour-live");
  var beats = $$(".beat", pour);
  /* progress thresholds: pool | sheet | gate (held) | ingot */
  var THRESHOLDS = [0, 0.27, 0.52, 0.8];
  var GATE_FROM = 0.52, GATE_TO = 0.79;
  var target = 0, shown = 0, lastScrollY = window.scrollY, velocity = 0;
  var activeBeat = 1, gateHeld = null, rafId = null, lastFrame = 0;

  function readTarget() {
    var rect = pour.getBoundingClientRect();
    var runway = rect.height - window.innerHeight;
    target = runway > 0 ? Math.min(1, Math.max(0, -rect.top / runway)) : 0;
    var dy = window.scrollY - lastScrollY;
    lastScrollY = window.scrollY;
    velocity = Math.max(-1, Math.min(1, dy / 90));
  }
  function apply(now) {
    /* catch-up smoothing, hand-rolled scrub; time-based so the pour settles
       in ~0.6s regardless of frame rate */
    var dt = lastFrame ? Math.min(0.1, (now - lastFrame) / 1000) : 1 / 60;
    lastFrame = now;
    shown += (target - shown) * (1 - Math.exp(-dt * 7));
    if (Math.abs(target - shown) < 0.0004) shown = target;
    velocity *= 0.92;
    if (mounted) {
      metal.setProgress(shown);
      if (Math.abs(velocity) > 0.001) metal.setVelocity(velocity);
    }
    var beat = 1;
    for (var i = 0; i < THRESHOLDS.length; i++) if (shown >= THRESHOLDS[i]) beat = i + 1;
    if (beat !== activeBeat) {
      activeBeat = beat;
      pour.setAttribute("data-beat", String(beat));
      beats.forEach(function (b) {
        b.setAttribute("data-active", String(Number(b.getAttribute("data-beat")) === beat));
      });
    }
    var held = shown >= GATE_FROM && shown <= GATE_TO;
    if (held !== gateHeld) {
      gateHeld = held;
      pour.setAttribute("data-gate", held ? "held" : "open");
      if (mounted) metal.setGate(held);
    }
    if (shown !== target || Math.abs(velocity) > 0.001) {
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
