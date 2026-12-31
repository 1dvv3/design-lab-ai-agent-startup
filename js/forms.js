/* Settle secondary pages: field integration + pricing counter + waitlist.
   Field contract (brief): canvas#field fixed behind content;
   window.SettleField = { setState(name, opts), burst(), setHolding(bool) };
   body[data-field-state] mirrors the state.
   If js/field.js exists it is loaded and driven through that API and this
   file never touches the canvas. If it does not exist yet, a quiet 2D
   fallback field is drawn instead so the pages still mean what they say:
   counting settles a layer, bounded stops at the edge, join adds your dot.
   Amber is the holding state only, in both paths. */
(function () {
  'use strict';
  var state = document.body.getAttribute('data-field-state') || 'galaxy';
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var field = null;          // window.SettleField once field.js loads
  var fallback = null;       // fallback controller, if used
  var pendingCount = null;   // last counting payload, replayed on field load
  var pendingOpts = null;    // last state opts (e.g. join:0), replayed likewise

  function setState(name, opts) {
    state = name; pendingOpts = opts || {};
    document.body.setAttribute('data-field-state', name);
    if (field && field.setState) { try { field.setState(name, opts || {}); } catch (e) {} }
    if (fallback) fallback.setState(name, opts || {});
  }

  /* ---------- fallback 2D field (only when field.js is absent) ---------- */
  function startFallback() {
    var canvas = document.getElementById('field');
    if (!canvas) return;
    var ctx = null;
    try { ctx = canvas.getContext('2d'); } catch (e) {}
    if (!ctx) return; // canvas already claimed (WebGL) — leave it alone
    var W = 0, H = 0, dots = [], raf = 0, mouse = { x: -9999, y: -9999 };
    var count = { jobs: 0, holding: 0 };
    var yourDot = null, joinT = 0;
    var seed = 7;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }

    function build() {
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      W = window.innerWidth; H = window.innerHeight;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var n = Math.max(160, Math.min(1000, Math.round(W * H / 1600)));
      seed = 7; dots = [];
      for (var i = 0; i < n; i++) {
        var r = rnd();
        dots.push({
          x: rnd() * W, y: rnd() * H,
          vx: (rnd() - .5) * .12, vy: (rnd() - .5) * .12,
          s: r < .06 ? 2.1 : (r < .3 ? 1.4 : .9),
          c: r < .06 ? '#F2EDE3' : (r < .72 ? '#A9B6FF' : '#4A5FC1'),
          a: .25 + rnd() * .65, tw: rnd() * 6.28
        });
      }
      if (reduced) draw(0);
    }

    function draw(t) {
      ctx.clearRect(0, 0, W, H);
      var bounded = state === 'bounded';
      var bx = W * .07, by = H * .16, bw = W * .86, bh = H * .68;
      if (bounded) {
        ctx.strokeStyle = 'rgba(74,95,193,.55)'; ctx.lineWidth = 1;
        ctx.strokeRect(bx, by, bw, bh);
      }
      for (var i = 0; i < dots.length; i++) {
        var d = dots[i];
        if (!reduced) {
          d.x += d.vx; d.y += d.vy;
          var dx = d.x - mouse.x, dy = d.y - mouse.y, d2 = dx * dx + dy * dy;
          if (d2 < 14400 && d2 > 1) { var f = 900 / d2; d.x += dx * f * .02; d.y += dy * f * .02; }
          if (bounded) {
            if (d.x < bx + 3) { d.x = bx + 3; d.vx = Math.abs(d.vx); }
            if (d.x > bx + bw - 3) { d.x = bx + bw - 3; d.vx = -Math.abs(d.vx); }
            if (d.y < by + 3) { d.y = by + 3; d.vy = Math.abs(d.vy); }
            if (d.y > by + bh - 3) { d.y = by + bh - 3; d.vy = -Math.abs(d.vy); }
          } else {
            if (d.x < -4) d.x = W + 4; if (d.x > W + 4) d.x = -4;
            if (d.y < -4) d.y = H + 4; if (d.y > H + 4) d.y = -4;
          }
        }
        var a = d.a * (reduced ? 1 : .78 + .22 * Math.sin(t / 1400 + d.tw));
        ctx.globalAlpha = a; ctx.fillStyle = d.c;
        ctx.beginPath(); ctx.arc(d.x, d.y, d.s, 0, 6.283); ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (bounded) { // three things that stop at the edge, holding (amber)
        ctx.fillStyle = '#FFB020';
        [.3, .5, .7].forEach(function (f) {
          ctx.beginPath(); ctx.arc(bx + bw, by + bh * f, 3, 0, 6.283); ctx.fill();
        });
      }
      if (state === 'counting') { // settled layer, counted along the base
        var shown = Math.min(count.jobs, 640);
        var perRow = Math.max(24, Math.floor(W / 22));
        for (var j = 0; j < shown; j++) {
          var col = j % perRow, row = Math.floor(j / perRow);
          var holding = j >= shown - Math.min(count.holding, shown);
          ctx.globalAlpha = .9;
          ctx.fillStyle = holding ? '#FFB020' : '#A9B6FF';
          ctx.beginPath();
          ctx.arc(24 + col * ((W - 48) / perRow), H - 26 - row * 16, 2.2, 0, 6.283);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      if (yourDot) { // your dot, holding its place (amber)
        var p = reduced ? 1 : Math.min(1, (t - joinT) / 1600);
        var e = 1 - Math.pow(1 - p, 3);
        var x = yourDot.x0 + (yourDot.x - yourDot.x0) * e;
        var y = yourDot.y0 + (yourDot.y - yourDot.y0) * e;
        if (p < 1) {
          ctx.strokeStyle = 'rgba(255,176,32,.5)'; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(x, y, 6 + p * 22, 0, 6.283); ctx.stroke();
        }
        ctx.fillStyle = '#FFB020';
        ctx.beginPath(); ctx.arc(x, y, 3.6, 0, 6.283); ctx.fill();
      }
    }
    function loop(t) { draw(t); raf = requestAnimationFrame(loop); }

    fallback = {
      setState: function (name, opts) {
        if (name === 'counting' && opts) {
          count.jobs = opts.jobs || 0; count.holding = opts.holding || 0;
        }
        if (reduced) draw(performance.now());
      },
      join: function () {
        yourDot = { x0: W + 20, y0: H * .3, x: W * .72, y: H * .38 };
        joinT = performance.now();
        if (reduced) draw(joinT);
      }
    };
    build();
    window.addEventListener('resize', build);
    window.addEventListener('pointermove', function (e) { mouse.x = e.clientX; mouse.y = e.clientY; }, { passive: true });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) cancelAnimationFrame(raf);
      else if (!reduced) raf = requestAnimationFrame(loop);
    });
    if (!reduced) raf = requestAnimationFrame(loop);
    if (pendingCount) fallback.setState('counting', pendingCount);
  }

  /* Load the real field if the hard-stuff builder has landed it. A HEAD
     check keeps a missing file from logging a console error. */
  function initField() {
    var canvas = document.getElementById('field');
    if (!canvas) return;
    if (window.SettleField) { field = window.SettleField; setState(state, pendingCount || pendingOpts); return; }
    var done = false, loading = false;
    function useFallback() { if (!done && !loading) { done = true; startFallback(); } }
    try {
      fetch('js/field.js', { method: 'HEAD' }).then(function (r) {
        if (!r.ok) { useFallback(); return; }
        var s = document.createElement('script');
        s.type = 'module'; // field.js is an ES module per the contract
        s.src = 'js/field.js';
        s.onload = function () {
          if (window.SettleField) {
            done = true; field = window.SettleField;
            setState(state, pendingCount || pendingOpts);
          } else { loading = false; useFallback(); }
        };
        s.onerror = function () { loading = false; useFallback(); };
        loading = true;
        document.head.appendChild(s);
      }).catch(useFallback);
    } catch (e) { useFallback(); }
    setTimeout(useFallback, 2500); // never leave a blank field waiting
  }

  /* ---------- pricing: count a month ---------- */
  function money(n) {
    return '$' + n.toLocaleString('en-AU', { maximumFractionDigits: n % 1 ? 2 : 0 });
  }
  function initPricing() {
    var slider = document.getElementById('jobs');
    if (!slider) return;
    var capInput = document.getElementById('cap');
    var out = {
      jobs: document.getElementById('r-jobs'),
      settled: document.getElementById('r-settled'),
      holding: document.getElementById('r-holding'),
      total: document.getElementById('r-total')
    };
    function price(jobs) { // $2 a settled job; past 2,000 a month, $1.50
      return Math.min(jobs, 2000) * 2 + Math.max(0, jobs - 2000) * 1.5;
    }
    function update() {
      var jobs = parseInt(slider.value, 10) || 0;
      var cap = capInput ? parseFloat(capInput.value) : NaN;
      var full = price(jobs);
      var charged = isNaN(cap) || cap <= 0 ? full : Math.min(full, cap);
      var holdingJobs = 0;
      if (charged < full) { // jobs past the ceiling hold; they are not charged
        var affordable = charged <= 4000 ? charged / 2 : 2000 + (charged - 4000) / 1.5;
        holdingJobs = Math.max(0, Math.round(jobs - affordable));
      }
      if (out.jobs) out.jobs.textContent = jobs.toLocaleString('en-AU');
      if (out.settled) out.settled.textContent =
        (jobs - holdingJobs).toLocaleString('en-AU') + ' settled · ' + money(charged);
      if (out.holding) out.holding.textContent = holdingJobs
        ? holdingJobs.toLocaleString('en-AU') + ' holding at your ceiling · $0'
        : 'none — under your ceiling';
      if (out.total) out.total.textContent = money(charged) + ' a month';
      pendingCount = { jobs: jobs, holding: holdingJobs, total: charged,
        count: Math.min(1, jobs / 3000) }; // contract: count is 0..1
      setState('counting', pendingCount);
    }
    slider.addEventListener('input', update);
    if (capInput) capInput.addEventListener('input', update);
    update();
  }

  /* ---------- waitlist: your dot joins ---------- */
  function initWaitlist() {
    var form = document.getElementById('join-form');
    if (!form) return;
    setState('join', { join: 0 }); // dot waits off-field until you join
    var email = document.getElementById('join-email');
    var error = document.getElementById('join-error');
    var done = document.getElementById('join-done');
    var ask = document.getElementById('join-ask');
    var joined = {}; // front-end only; nothing is sent anywhere
    function fail(msg) {
      error.textContent = msg; error.hidden = false;
      email.setAttribute('aria-invalid', 'true'); email.focus();
    }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var value = (email.value || '').trim().toLowerCase();
      if (!value) { fail('An email address is the one thing we need.'); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) {
        fail('That address doesn’t look complete — check it and try again.'); return;
      }
      if (joined[value]) { fail('That address is already in the field. One place is enough.'); return; }
      joined[value] = true;
      setState('join', { join: 1 }); // your dot travels in and takes its place
      error.hidden = true; email.removeAttribute('aria-invalid');
      form.hidden = true; done.hidden = false; ask.hidden = false;
      if (field) {
        if (field.burst) { try { field.burst(); } catch (err) {} }
        if (field.setHolding) { try { field.setHolding(true); } catch (err) {} }
      }
      if (fallback) fallback.join();
      var h = done.querySelector('h2');
      if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
    });
    email.addEventListener('input', function () {
      error.hidden = true; email.removeAttribute('aria-invalid');
    });
    var askForm = document.getElementById('ask-form');
    if (askForm) {
      askForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var job = document.getElementById('ask-job');
        var thanks = document.getElementById('ask-thanks');
        askForm.hidden = true; thanks.hidden = false;
        thanks.textContent = (job && job.value.trim())
          ? 'Noted. That’s the first job we’ll set up with you.'
          : 'No rush. You can tell us when your place opens.';
      });
      var skip = document.getElementById('ask-skip');
      if (skip) skip.addEventListener('click', function () {
        askForm.hidden = true;
        var thanks = document.getElementById('ask-thanks');
        thanks.hidden = false;
        thanks.textContent = 'No rush. You can tell us when your place opens.';
      });
    }
  }

  /* Fixed header turns solid once content scrolls under it, so nav text
     never sits on top of page text (the old overlap bug class). */
  function initChrome() {
    var head = document.getElementById('site-head');
    if (!head) return;
    function onScroll() { head.classList.toggle('is-solid', window.scrollY > 24); }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  document.addEventListener('DOMContentLoaded', function () {
    initChrome();
    initPricing();   // sets pendingCount before the field arrives
    initWaitlist();
    initField();
  });
})();
