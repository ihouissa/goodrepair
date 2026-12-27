// The page must never stay empty. This small file does not depend on the rest of the app.
(function () {
  function show() {
    var root = document.getElementById('root'); if (!root || root.childElementCount) return
    root.innerHTML = '<main class="pa-boot" role="alert"><h1>The app did not open</h1><p>It may have been updated, or the connection stopped. Your work on this device is still there.</p><button type="button">Try again</button></main>'
    root.querySelector('button').onclick = window.paAgain
  }
  // Forget the saved copy of the screens, not the saved work
  window.paAgain = function () { var end = function () { location.reload() }, t = setTimeout(end, 3000); Promise.all([window.caches ? caches.keys().then(function (k) { return Promise.all(k.filter(function (n) { return n.indexOf('shell-') === 0 }).map(function (n) { return caches.delete(n) })) }) : 0, navigator.serviceWorker ? navigator.serviceWorker.getRegistrations().then(function (r) { return Promise.all(r.map(function (x) { return x.unregister() })) }) : 0]).then(function () { clearTimeout(t); end() }, end) }
  addEventListener('error', function (e) { if (e.target && e.target.tagName === 'SCRIPT') { if (document.readyState === 'loading') addEventListener('DOMContentLoaded', show); else show() } }, true)
  addEventListener('DOMContentLoaded', function () { setTimeout(show, 12000) })
})()
