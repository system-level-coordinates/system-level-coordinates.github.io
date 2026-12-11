/* Presentation controls only. Reuse original DOM and data without copying simulations. */
(() => {
  const toggle = document.querySelector('.book-menu-toggle');
  const sidebar = document.querySelector('.book-sidebar');
  const shade = document.querySelector('.book-menu-shade');
  const content = document.querySelector('.book-content');
  const mobile = matchMedia('(max-width: 900px)');
  function setMenu(open) {
    document.body.classList.toggle('book-menu-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    shade.hidden = !open;
    content.inert = open;
    if (open) sidebar.querySelector('a[aria-current="page"]').focus();
    if (open) requestAnimationFrame(updatePosition);
  }
  toggle.addEventListener('click', () => setMenu(toggle.getAttribute('aria-expanded') !== 'true'));
  shade.addEventListener('click', () => { setMenu(false); toggle.focus(); });
  sidebar.addEventListener('click', event => {
    if (event.target.closest('a') && mobile.matches) setMenu(false);
  });
  mobile.addEventListener('change', () => setMenu(false));
  document.addEventListener('keydown', event => {
    if (!document.body.classList.contains('book-menu-open')) return;
    if (event.key === 'Escape') { setMenu(false); toggle.focus(); }
    if (event.key === 'Tab') {
      const controls = [toggle, ...sidebar.querySelectorAll('a')];
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });

  const toc = [...document.querySelectorAll('.book-toc a')];
  const onpage = document.querySelector('.book-onpage');
  const headings = toc.map(link => document.getElementById(link.hash.slice(1)));
  const crumb = document.querySelector('.book-crumb-section');
  const crumbText = crumb?.querySelector('[data-book-section]');
  const pageLabel = document.querySelector('.book-crumbs [aria-current="page"]')?.textContent.trim() || document.title;
  const readingLine = () => document.querySelector('.book-topbar').getBoundingClientRect().bottom + 30;
  let queued = false;
  function currentSection() {
    let current = -1;
    headings.forEach((heading, index) => {
      if (heading && heading.getBoundingClientRect().top <= 150) current = index;
    });
    return current;
  }
  function updatePosition() {
    queued = false;
    const current = currentSection();
    toc.forEach((link, index) => {
      if (index === current) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
    if (crumb) {
      crumb.hidden = current < 0;
      crumbText.textContent = current < 0 ? '' : toc[current].textContent;
    }
    const active = toc[current];
    // Keep the current section visible inside the "On this page" pane only; the contents pane never moves.
    if (active && onpage && !mobile.matches && onpage.scrollHeight > onpage.clientHeight) {
      const box = onpage.getBoundingClientRect(), item = active.getBoundingClientRect();
      if (item.top < box.top + 36 || item.bottom > box.bottom - 36)
        onpage.scrollTop += item.top - box.top - box.height / 2;
    }
    checkReturnReached();
  }
  ['scroll', 'resize'].forEach(type => addEventListener(type, () => {
    if (!queued) { queued = true; requestAnimationFrame(updatePosition); }
  }, {passive:true}));

  // Back to where you were: in-text links remember the reading position they left.
  const STACK = 'book-return-stack', RESTORE = 'book-return-restore';
  const read = key => { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } };
  const write = (key, value) => { try { value == null ? sessionStorage.removeItem(key) : sessionStorage.setItem(key, JSON.stringify(value)); } catch {} };
  const stack = () => { const value = read(STACK); return Array.isArray(value) ? value : []; };
  const samePath = entry => new URL(entry.path, location.href).pathname === location.pathname;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  function anchorHere() {
    const line = readingLine();
    let best = null;
    for (const element of content.querySelectorAll('[id]')) {
      if (element.closest('svg') || !element.getClientRects().length) continue;
      const top = element.getBoundingClientRect().top;
      if (top <= line && (!best || top > best.top)) best = {id: element.id, top};
    }
    return best && {id: best.id, offset: line - best.top};
  }
  function targetTop(entry) {
    const element = entry.anchor && document.getElementById(entry.anchor.id);
    return element ? element.getBoundingClientRect().top + scrollY - readingLine() + entry.anchor.offset : entry.y;
  }
  const pill = document.createElement('div');
  pill.className = 'book-return';
  pill.hidden = true;
  pill.setAttribute('role', 'region');
  pill.setAttribute('aria-label', 'Return to your reading position');
  pill.innerHTML = '<button class="book-return-go" type="button"><span class="book-return-icon" aria-hidden="true">↩</span><span class="book-return-text"><span>Back to </span><span class="book-return-where"></span></span></button><button class="book-return-close" type="button" aria-label="Dismiss">×</button>';
  document.body.append(pill);
  const [goButton, closeButton] = pill.querySelectorAll('button');
  function renderReturn() {
    const entry = stack().at(-1);
    pill.hidden = !entry;
    if (!entry) return;
    const where = samePath(entry) ? (entry.section || 'where you were') : entry.page + (entry.section ? ' · ' + entry.section : '');
    pill.querySelector('.book-return-where').textContent = where;
    goButton.setAttribute('aria-label', 'Back to ' + where);
  }
  function checkReturnReached() {
    if (pill.hidden) return;
    const entry = stack().at(-1);
    if (entry && samePath(entry) && Math.abs(scrollY - targetTop(entry)) < 80 && !entry.fresh) {
      write(STACK, stack().slice(0, -1));
      renderReturn();
    }
  }
  content.addEventListener('click', event => {
    const link = event.target.closest('a[href]');
    if (!link || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if ((link.target && link.target !== '_self') || link.closest('.continue-reading, footer, .gateway-section, .book-demo-tools')) return;
    const url = new URL(link.href, location.href);
    if (url.origin !== location.origin) return;
    const here = url.pathname === location.pathname;
    if (here ? url.hash.length < 2 : !url.pathname.endsWith('.html')) return;
    const current = currentSection();
    const entry = {path: location.pathname + location.search, hash: location.hash, page: pageLabel,
                   section: current < 0 ? '' : toc[current].textContent, anchor: anchorHere(), y: scrollY, fresh: here};
    write(STACK, [...stack(), entry].slice(-10));
    if (here) {
      renderReturn();
      // Ignore the jump itself; reaching the old position by scrolling later dismisses the button.
      setTimeout(() => { const all = stack(); if (all.length) { delete all.at(-1).fresh; write(STACK, all); } }, 1200);
    }
  });
  goButton.addEventListener('click', () => {
    const all = stack(), entry = all.pop();
    write(STACK, all);
    if (!entry) return renderReturn();
    if (samePath(entry)) {
      history.replaceState(history.state, '', entry.path + entry.hash);
      scrollTo({top: targetTop(entry), behavior: reduceMotion.matches ? 'instant' : 'smooth'});
      renderReturn();
    } else {
      write(RESTORE, entry);
      location.href = new URL(entry.path, location.href).href;
    }
  });
  closeButton.addEventListener('click', () => { write(STACK, []); renderReturn(); });
  // Arriving back from another page: restore the exact position, again after math and fonts settle.
  const pending = read(RESTORE);
  write(RESTORE, null);
  if (pending && samePath(pending)) {
    history.replaceState(history.state, '', pending.path + pending.hash);
    const settle = () => scrollTo({top: targetTop(pending), behavior: 'instant'});
    settle();
    let moved = false;
    for (const name of ['wheel', 'touchstart', 'keydown', 'pointerdown'])
      addEventListener(name, () => { moved = true; }, {once: true, passive: true});
    addEventListener('load', async () => {
      if (window.MathJax?.startup?.promise) await window.MathJax.startup.promise;
      if (document.fonts?.ready) await document.fonts.ready;
      if (!moved) settle();
    }, {once: true});
  } else if (performance.getEntriesByType('navigation')[0]?.type === 'back_forward') {
    // The browser's own Back already returned here, so drop the matching entry.
    const all = stack();
    if (all.length && samePath(all.at(-1))) { all.pop(); write(STACK, all); }
  }
  addEventListener('pageshow', renderReturn);
  renderReturn();
  updatePosition();

  const dialog = document.createElement('dialog');
  dialog.className = 'book-focus';
  dialog.setAttribute('aria-labelledby', 'book-focus-title');
  dialog.innerHTML = '<div class="book-focus-bar"><strong id="book-focus-title"></strong><button class="book-focus-close" type="button">Back to reading <span aria-hidden="true">×</span></button></div><div class="book-focus-body"></div>';
  document.body.append(dialog);
  const stage = dialog.querySelector('.book-focus-body');
  const close = dialog.querySelector('button');
  let active = null;
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (!active) return;
    const {example, marker, button, wasOpen, scrollY, overflow} = active;
    marker.replaceWith(example);
    example.classList.remove('book-expanded');
    if (example.tagName === 'DETAILS') example.open = wasOpen;
    document.body.style.overflow = overflow;
    active = null;
    window.scrollTo({top:scrollY,behavior:'instant'});
    button.focus({preventScroll:true});
    dispatchEvent(new Event('resize'));
    updatePosition();
  });
  const selector = '.demo, .learn-gallery, .learn-playground, .learn-coordinate, .predict-heatmap, .predict-paper-figure';
  document.querySelectorAll(selector).forEach(example => {
    if (example.parentElement.closest(selector)) return;
    if (example.closest('[data-no-expand]')) return; // a chapter can opt out of the expand button
    const heading = example.querySelector('h3, h2');
    const name = heading?.textContent.trim() || example.getAttribute('aria-label') || 'Interactive example';
    const tools = document.createElement('div');
    tools.className = 'book-demo-tools';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'book-demo-expand';
    button.setAttribute('aria-label', 'Expand example: ' + name);
    button.innerHTML = 'Expand example <span aria-hidden="true">⤢</span>';
    tools.append(button);
    // Keep the native summary as the first child of a details element.
    if (example.tagName === 'DETAILS') example.querySelector('summary').after(tools);
    else if (example.matches('.coordinate-response-demo, .comparison-feature')) example.append(tools);
    else example.prepend(tools);
    button.addEventListener('click', () => {
      const marker = document.createComment('expanded example location');
      active = {example, marker, button, wasOpen: example.open, scrollY:window.scrollY, overflow:document.body.style.overflow};
      example.before(marker);
      stage.append(example);
      example.classList.add('book-expanded');
      if (example.tagName === 'DETAILS') example.open = true;
      dialog.querySelector('strong').textContent = name;
      document.body.style.overflow = 'hidden';
      dialog.showModal();
      dialog.scrollTop = 0;
      close.focus({preventScroll:true});
      dispatchEvent(new Event('resize'));
    });
  });
})();
