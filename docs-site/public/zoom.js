// A picture in a page opens at full size on a click, and closes on a
// click, Esc or the browser's back gesture for dialogs. No library:
// the page's own <img> is shown again, larger, in a <dialog>.
(() => {
  let dialog;
  const open = (img) => {
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'bosun-zoom';
      dialog.setAttribute('aria-label', 'Picture at full size');
      dialog.addEventListener('click', () => dialog.close());
      document.body.append(dialog);
    }
    const big = new Image();
    big.src = img.currentSrc || img.src;
    big.alt = img.alt;
    dialog.replaceChildren(big);
    dialog.showModal();
  };
  document.addEventListener('click', (e) => {
    const img = e.target instanceof Element ? e.target.closest('.sl-markdown-content img') : null;
    if (!img || img.closest('a')) return;
    open(img);
  });
  document.addEventListener('keydown', (e) => {
    const img = document.activeElement;
    if ((e.key === 'Enter' || e.key === ' ') && img instanceof HTMLImageElement && img.matches('.sl-markdown-content img')) {
      e.preventDefault();
      open(img);
    }
  });
  // reachable by keyboard, and announced as something that opens
  const mark = () =>
    document.querySelectorAll('.sl-markdown-content img:not([tabindex])').forEach((img) => {
      if (img.closest('a')) return;
      img.tabIndex = 0;
      img.setAttribute('role', 'button');
      img.title = 'Click to see it at full size';
    });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mark);
  else mark();
})();
