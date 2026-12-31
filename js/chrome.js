/* Ferro v3 chrome: discreet header. The beam is the wordmark at rest;
   once the pour starts (or on subpages, once scrolled) the compact
   header takes a ground and the small wordmark fades in. */
(function () {
  "use strict";
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var home = document.body.classList.contains("home");
  function update() {
    var y = window.scrollY || 0;
    var threshold = home ? window.innerHeight * 0.5 : 24;
    document.body.classList.toggle("chrome-solid", y > 24);
    document.body.classList.toggle("wordmark-on", y > threshold);
  }
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update);
  update();
})();
