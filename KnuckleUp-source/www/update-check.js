/* Knuckle Up update notice.
   Checks published GitHub Releases only; unfinished commits are never offered. */
(function () {
  'use strict';
  const CURRENT_VERSION = '0.5-hand';
  const RELEASES_API = 'https://api.github.com/repos/pixel549/KnuckleUp/releases/latest';
  const panel = document.getElementById('ku-update');
  const title = document.getElementById('ku-update-title');
  const notes = document.getElementById('ku-update-notes');
  const link = document.getElementById('ku-update-link');
  const close = document.getElementById('ku-update-close');

  if (!panel || !title || !notes || !link || !close) return;

  function versionParts(value) {
    const matches = String(value || '').match(/\d+/g);
    return matches ? matches.map(Number) : [];
  }
  function isNewer(candidate, installed) {
    const a = versionParts(candidate), b = versionParts(installed);
    if (!a.length) return false;
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const x = a[i] || 0, y = b[i] || 0;
      if (x !== y) return x > y;
    }
    return false;
  }
  function showRelease(release) {
    try {
      if (localStorage.getItem('ku_update_dismissed') === release.tag_name) return;
    } catch (e) {}
    title.textContent = 'UPDATE AVAILABLE · ' + release.tag_name;
    const body = String(release.body || '').replace(/\s+/g, ' ').trim();
    notes.textContent = body ? body.slice(0, 190) : 'A newer version of Knuckle Up is ready.';
    link.href = release.html_url || 'https://github.com/pixel549/KnuckleUp/releases/latest';
    panel.style.display = 'flex';
    panel.setAttribute('aria-hidden', 'false');
  }
  close.addEventListener('click', function () {
    panel.style.display = 'none';
    panel.setAttribute('aria-hidden', 'true');
    try {
      const tag = title.textContent.split('·').pop().trim();
      if (tag) localStorage.setItem('ku_update_dismissed', tag);
    } catch (e) {}
  });

  // Silent on startup when offline, rate-limited, or no release exists.
  fetch(RELEASES_API, {
    headers: { Accept: 'application/vnd.github+json' },
    cache: 'no-store'
  }).then(function (response) {
    if (!response.ok) throw new Error('No published release');
    return response.json();
  }).then(function (release) {
    if (release && !release.draft && !release.prerelease &&
        release.tag_name && isNewer(release.tag_name, CURRENT_VERSION)) {
      showRelease(release);
    }
  }).catch(function () {});
})();
