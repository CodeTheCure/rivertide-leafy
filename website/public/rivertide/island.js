/* Leafy island nav on the Rivertide page: hover opens it on a mouse, a tap toggles it on
   touch, Esc and any press outside close it. */
(function () {
  var island = document.querySelector('[data-leafy-island]');
  if (!island) return;
  var trigger = island.querySelector('.leafy-island__trigger');
  var canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var timer;

  function setOpen(open) {
    island.setAttribute('data-open', String(open));
    trigger.setAttribute('aria-expanded', String(open));
  }

  function clearTimer() {
    window.clearTimeout(timer);
  }

  island.addEventListener('pointerenter', function () {
    if (!canHover) return;
    clearTimer();
    timer = window.setTimeout(function () { setOpen(true); }, 90);
  });
  island.addEventListener('pointerleave', function () {
    if (!canHover) return;
    clearTimer();
    timer = window.setTimeout(function () { setOpen(false); }, 230);
  });
  trigger.addEventListener('click', function () {
    clearTimer();
    setOpen(island.getAttribute('data-open') !== 'true');
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && island.getAttribute('data-open') === 'true') setOpen(false);
  });
  document.addEventListener('pointerdown', function (event) {
    if (!island.contains(event.target)) setOpen(false);
  });
  island.addEventListener('focusin', function () {
    if (island.matches(':focus-within')) setOpen(true);
  });
  island.addEventListener('focusout', function (event) {
    if (!island.contains(event.relatedTarget)) setOpen(false);
  });
  Array.prototype.forEach.call(island.querySelectorAll('a'), function (link) {
    link.addEventListener('click', function () { setOpen(false); });
  });
})();
