'use strict';
(() => {
  const splash = document.getElementById('launch-splash');
  if (!splash) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let done = false;
  let timer;
  const exit = () => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    document.removeEventListener('keydown', skip);
    splash.classList.add('finished');
    if (reduced) splash.remove();
    else setTimeout(() => splash.remove(), 340);
  };
  const skip = e => { if (e.key === 'Escape' || e.key === 'Tab') exit(); };
  // Begin after the WebView has painted instead of using its preload time.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (done) return;
    splash.classList.remove('launch-pending');
    splash.classList.add('is-playing');
    timer = setTimeout(exit, reduced ? 120 : 1400);
  }));
  // Do not replay on returning from Android's browser, or on resumed tabs.
  splash.addEventListener('click', exit, {once:true});
  document.addEventListener('keydown', skip);
})();
