// © 2026 Andrii Prepiialo (aka justdamngood). All rights reserved.
// Songsterr only. Runs before the page's own scripts start.
// A song opened in Songsterr's Tab view takes seconds to switch to Chords, so ask Songsterr's own API
// whether the song has chords and, if so, open the Chords address straight away.
(() => {
  const m = location.pathname.match(/-tab-s(\d+)/);
  if (!m) return;
  const href0 = location.href;
  fetch('/api/song/' + m[1], { credentials: 'same-origin' })
    .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
    .then(info => {
      if (location.href !== href0 || !info || !info.hasChords) return;
      const u = new URL(href0);
      u.pathname = u.pathname.replace(/-tab-s(\d+)/, '-chords-s$1');
      history.replaceState(history.state, '', u.pathname + u.search + u.hash);
      window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
    })
    .catch(() => {});
})();
