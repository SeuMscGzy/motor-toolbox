'use strict';
// References to a specific experiment or appendix still open that item.
// Nothing expands during ordinary, top-to-bottom reading.
function revealReference() {
  if (!location.hash) return;
  let name;
  try { name = decodeURIComponent(location.hash.slice(1)); }
  catch { return; }
  const target = document.getElementById(name);
  if (!target) return;
  let changed = false;
  for (let parent = target; parent; parent = parent.parentElement) {
    if (parent.tagName === 'DETAILS' && !parent.open) {
      parent.open = true;
      changed = true;
    }
  }
  if (changed) requestAnimationFrame(() => target.scrollIntoView({block:'start',behavior:'instant'}));
}
revealReference();
window.addEventListener('hashchange', revealReference);

// Under file:// the browser can open a neighbouring source file instead of saving it.
// The lesson already has its source in the preview, so no local-file fetch is needed.
if (location.protocol === 'file:') {
  for (const link of document.querySelectorAll('a[download][data-source-id]')) {
    link.addEventListener('click', event => {
      if (event.button !== 0 || event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
      const source = document.getElementById(link.dataset.sourceId);
      if (!source) return;
      event.preventDefault();
      const text = (source.content ?? source).textContent;
      const url = URL.createObjectURL(new Blob([text], {type:'application/octet-stream'}));
      const save = document.createElement('a');
      save.href = url;
      save.download = link.download;
      save.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    });
  }
}
