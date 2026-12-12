'use strict';

// Older links go straight to the same exercise or question in its new section.
function forwardLegacyReference() {
  const target = document.querySelector('[data-reference-destination]');
  const next = [...document.querySelectorAll('a[data-former-hash]')]
    .find(link => link.dataset.formerHash === location.hash);
  if (target) {
    const anchor = /^#qa-[a-z0-9-]+$/.test(location.hash) && document.getElementById(location.hash.slice(1))
      ? location.hash : '#faq';
    location.replace(new URL(target.getAttribute('href') + anchor, location.href));
  } else if (next) {
    location.replace(next.href);
  }
}
forwardLegacyReference();
window.addEventListener('hashchange', forwardLegacyReference);
