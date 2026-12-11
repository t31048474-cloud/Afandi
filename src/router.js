// History-API router with lazily loaded views.
// A view module exports render(ctx) → Element | Promise<Element> and optional unmount().
// ctx passed to views = shared ctx + { params, query, navigate }.
// A page that takes longer than busyDelay to arrive marks the outlet aria-busy and calls
// onBusy(true); the old page stays usable meanwhile, and onBusy(false) follows once the
// newest navigation is shown or has failed.
// guard(path with its query, ctx) may return another address; onStart(pathname, { refresh })
// follows it at once, before the page loads (the camera sets off then); onNavigate(current,
// { refresh, scrollY, view, module }) follows once the page is shown, view being the ctx it got
// and module the view module that drew it.

function compile(path) {
  const keys = [];
  const source = path
    .replace(/\/+$/, '')
    .replace(/:(\w+)/g, (_, key) => {
      keys.push(key);
      return '([^/]+)';
    });
  return { re: new RegExp(`^${source || '/'}$`), keys };
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function matchRoute(routes, pathname) {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  for (const route of routes) {
    const { re, keys } = compile(route.path);
    const m = re.exec(clean);
    if (!m) continue;
    const params = {};
    keys.forEach((key, i) => {
      params[key] = safeDecode(m[i + 1]);
    });
    return { route, params };
  }
  return null;
}

export function createRouter({ routes, outlet, ctx = {}, guard = null, notFound, error, onStart, onNavigate, onBusy, busyDelay = 150, win = window }) {
  let active = null;
  let seq = 0;
  let firstRender = true;
  let busyTimer = null;
  let pending = false;

  const router = {
    current: { path: '/', params: {}, query: new URLSearchParams() },
    // True from a navigation's start until its page is shown (or has failed).
    get pending() {
      return pending;
    },
    navigate: (path, { replace = false } = {}) => (mayLeave() ? render(path, { replace, push: true }) : Promise.resolve()),
    refresh: () => render(currentUrl(), { push: false, refresh: true }),
    async start() {
      win.addEventListener('popstate', onPopState);
      win.document.addEventListener('click', onClick);
      await render(currentUrl(), { push: false });
    },
    stop() {
      win.removeEventListener('popstate', onPopState);
      win.document.removeEventListener('click', onClick);
      clearTimeout(busyTimer);
    },
  };

  // A view may ask before it is left (an unfinished mock or run). A refresh, such as a
  // language switch, redraws the same page and never asks.
  function mayLeave() {
    return active?.beforeLeave?.() !== false;
  }

  function onPopState() {
    if (!mayLeave()) {
      // Back already moved the address; put the page the pupil chose to stay on back in it.
      const query = router.current.query.toString();
      win.history.pushState({}, '', router.current.path + (query ? `?${query}` : ''));
      return;
    }
    render(currentUrl(), { push: false });
  }

  function currentUrl() {
    return win.location.pathname + win.location.search;
  }

  // Fast pages never show the bar, so quick taps do not flicker.
  function setBusy(on) {
    clearTimeout(busyTimer);
    busyTimer = null;
    if (on) {
      busyTimer = setTimeout(() => {
        outlet.setAttribute('aria-busy', 'true');
        onBusy?.(true);
      }, busyDelay);
    } else if (outlet.hasAttribute('aria-busy')) {
      outlet.removeAttribute('aria-busy');
      onBusy?.(false);
    }
  }

  async function render(url, { replace = false, push = true, refresh = false }) {
    // A refresh (a language switch) that overtakes a page still loading draws that page for the
    // first time: scroll reset, heading focused, nothing kept from the page before.
    refresh = refresh && !pending;
    const scrollY = refresh ? win.scrollY : 0;
    const u = new URL(url, win.location.origin);
    let pathname = u.pathname;
    let search = u.search;
    const redirect = guard ? guard(pathname + search, ctx) : null;
    if (redirect) {
      const r = new URL(redirect, win.location.origin);
      pathname = r.pathname;
      search = r.search;
    }
    const target = pathname + search;
    if (push && !replace) win.history.pushState({}, '', target);
    else if (push || redirect) win.history.replaceState({}, '', target);

    const mine = ++seq;
    pending = true;
    onStart?.(pathname, { refresh });
    setBusy(true);
    try {
      await show(mine, pathname, search, { refresh, scrollY });
    } finally {
      // A newer navigation owns the busy state from here on.
      if (mine === seq) {
        pending = false;
        setBusy(false);
      }
    }
  }

  async function show(mine, pathname, search, { refresh, scrollY }) {
    const match = matchRoute(routes, pathname);
    let module;
    try {
      module = await (match ? match.route.load() : notFound());
    } catch {
      module = await error();
    }
    if (mine !== seq) return;

    if (active?.unmount) active.unmount();
    active = null;

    const current = { path: pathname, params: match ? match.params : {}, query: new URLSearchParams(search) };
    router.current = current;
    const viewCtx = { ...ctx, params: current.params, query: current.query, navigate: router.navigate };
    let el;
    try {
      el = await module.render(viewCtx);
    } catch {
      if (mine !== seq) return;
      module = await error();
      el = await module.render(viewCtx);
    }
    if (mine !== seq) return;
    await swapPage(el, { animate: !refresh && !firstRender });
    firstRender = false;
    active = module;

    const heading = outlet.querySelector('h1');
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      if (!refresh) heading.focus?.({ preventScroll: true });
    }
    // Cleared before onNavigate, so whatever it starts sees the newest page as shown.
    if (mine === seq) pending = false;
    onNavigate?.(current, { refresh, scrollY, view: viewCtx, module });
  }

  // The old page stays until the new one is ready, then the two cross over.
  async function swapPage(el, { animate }) {
    const swap = () => {
      while (outlet.firstChild) outlet.removeChild(outlet.firstChild);
      if (el) outlet.append(el);
    };
    const doc = win.document;
    const reduced = win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    if (!animate || reduced || !doc.startViewTransition) {
      swap();
      return;
    }
    const transition = doc.startViewTransition(swap);
    // A quick second tap skips the running animation; that is expected, not an error.
    transition.ready?.catch(() => {});
    transition.finished?.catch(() => {});
    await transition.updateCallbackDone.catch(() => {});
  }

  function onClick(event) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = event.target?.closest?.('a[href]');
    if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return;
    const url = new URL(anchor.getAttribute('href'), win.location.href);
    if (url.origin !== win.location.origin) return;
    event.preventDefault();
    router.navigate(url.pathname + url.search);
  }

  return router;
}
