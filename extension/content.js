(() => {
  const chrome = globalThis.chrome || globalThis.browser;
  const selector = 'ytd-rich-item-renderer,ytd-video-renderer,ytd-compact-video-renderer,ytd-grid-video-renderer,ytd-reel-item-renderer,yt-lockup-view-model,ytm-shorts-lockup-view-model,yt-shorts-lockup-view-model';
  const defaults = {enabled:true,hideAllAI:false,reveal:false};
  let settings = {...defaults}, timer, busy = false;
  const results = new Map(), cards = new WeakMap(), overrides = new Map();
  const disclosed = new Set();
  const checkedDisclosures = new Map();
  let disclosureBusy = false;

  async function checkNearbyDisclosures(ids) {
    if (disclosureBusy) return;
    const batch = [...new Set(ids)].filter(id => (checkedDisclosures.get(id) ?? 0) < Date.now()).slice(0, 4);
    if (!batch.length) return;
    disclosureBusy = true;
    try {
      const response = await chrome.runtime.sendMessage({type:'disclosures', ids:batch});
      for (const id of batch) checkedDisclosures.set(id, Date.now() + 300000);
      for (const id of response?.ids ?? []) disclosed.add(id);
      if (response?.ids?.length) schedule();
    } catch { /* The extension may have been reloaded. */ }
    finally { disclosureBusy = false; }
  }
  let watchPanel;
  let blockedVideo;
  const pauseBlocked = event => {
    if (event.target === blockedVideo && settings.enabled && !settings.reveal &&
        location.pathname === '/watch' && new URL(location.href).searchParams.get('v') === watchPanel?.dataset.videoId) {
      blockedVideo.pause();
    }
  };
  document.addEventListener('play', pauseBlocked, true);

  function hasDisclosure(root, selector) {
    const label = /^(?:AI|AI-generated or altered|Altered or synthetic content)$/i;
    return [...root.querySelectorAll(selector)].some(node =>
      !node.closest('.cf-panel, #video-title, h1, #description, #description-inline-expander, #owner, #actions, [hidden]') &&
      [node.textContent, node.getAttribute('aria-label'), node.getAttribute('title')]
        .some(value => label.test(value?.trim() || ''))
    );
  }

  function updateWatch() {
    const id = location.pathname === '/watch' && new URL(location.href).searchParams.get('v');
    const watch = id && valid.test(id) && document.querySelector('ytd-watch-flexy:not([hidden])');
    const pageId = watch && watch.getAttribute('video-id');
    const metadata = watch && (!pageId || pageId === id) &&
      watch.querySelector('ytd-watch-metadata, #meta-contents, #info-contents');
    if (metadata) {
      const badgeNodes = 'button, [role="button"], [aria-label], [title], yt-formatted-string, span, ytd-metadata-row-renderer #title';
      const title = metadata.querySelector('#title h1, h1');
      // Some layouts render the chip as a plain custom element or a text node.
      const walker = document.createTreeWalker(metadata, NodeFilter.SHOW_TEXT);
      let nativeChip = false;
      if (title) for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (!parent || parent.closest('h1, .cf-panel, #owner, #actions, #description, #description-inline-expander, [hidden]')) continue;
        if (!(title.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
        if (/^(?:[ⓘℹ]\s*)?AI$/i.test(node.textContent.trim())) {
          nativeChip = true;
          break;
        }
      }
      if (nativeChip || hasDisclosure(metadata, badgeNodes)) disclosed.add(id);
    }
    const show = settings.enabled && metadata && disclosed.has(id);
    const hide = show && !settings.reveal && (overrides.get(id) ?? settings.hideAllAI);
    const video = hide ? watch.querySelector('#movie_player video') : null;
    if (blockedVideo !== video) {
      blockedVideo?.removeAttribute('data-cf-blocked');
      blockedVideo = video;
      if (video) {
        video.setAttribute('data-cf-blocked', '');
        if (!video.paused) video.pause();
      }
    }
    if (!show) {
      watchPanel?.remove();
      watchPanel = null;
      return;
    }
    const signature = JSON.stringify([id, hide, settings.reveal]);
    if (watchPanel?.dataset.signature === signature && watchPanel.isConnected) return;
    watchPanel?.remove();
    watchPanel = document.createElement('div');
    watchPanel.className = 'cf-panel cf-youtube-disclosure';
    watchPanel.dataset.videoId = id;
    watchPanel.dataset.signature = signature;
    watchPanel.textContent = hide ? 'Playback blocked · YouTube labeled this video as AI-generated or altered' : 'YouTube labeled this video as AI-generated or altered';
    if (!settings.reveal) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = hide ? 'Restore' : 'Hide video';
      button.onclick = () => { overrides.set(id, !hide); updateWatch(); schedule(); };
      watchPanel.append(button);
    }
    metadata.prepend(watchPanel);
  }

  const valid = /^[\w-]{11}$/;
  function identify(card) {
    for (const a of card.querySelectorAll('a[href]')) {
      const u = new URL(a.href, location.href);
      if (u.origin !== location.origin) continue;
      const id = u.pathname === '/watch' ? u.searchParams.get('v') : u.pathname.match(/^\/shorts\/([\w-]{11})(?:\/|$)/)?.[1];
      if (valid.test(id || '')) return id;
    }
  }
  function nodes() {
    return [...document.querySelectorAll(selector)].filter(c => !c.parentElement?.closest(selector));
  }
  function paint(card,id) {
    const old = cards.get(card);
    if (old?.id !== id) {old?.panel.remove(); card.removeAttribute('data-cf-hidden');}
    const result = results.get(id)?.result;
    const labels = {
      fully_generated: 'Likely AI-generated',
      automated: 'Likely automated AI content',
      partial: 'Likely partial AI use'
    };
    if (hasDisclosure(card, 'ytd-badge-supported-renderer, yt-badge-view-model, .yt-badge-shape, .yt-badge-shape__text')) disclosed.add(id);
    const label = settings.enabled && disclosed.has(id) ? 'YouTube labeled this video as AI-generated or altered' : settings.enabled && result?.status === 'analyzed' &&
      result.confidence >= 0.8 && Object.hasOwn(labels, result.category) && labels[result.category];
    if (!label) {
      old?.panel.remove();
      cards.delete(card);
      card.removeAttribute('data-cf-hidden');
      return;
    }
    const hide = !settings.reveal && (overrides.get(id) ?? settings.hideAllAI);
    const signature = JSON.stringify([label, hide, settings.reveal]);
    if (old?.id === id && old.signature === signature && old.panel.isConnected) return;
    old?.panel.remove();

    const panel = document.createElement('div');
    panel.className = disclosed.has(id) ? 'cf-panel cf-youtube-disclosure' : 'cf-panel';
    const badge = document.createElement('span');
    badge.textContent = hide ? 'Hidden · ' + label : label;
    panel.append(badge);
    if (!settings.reveal) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = hide ? 'Restore' : 'Hide video';
      button.onclick = event => {
        event.preventDefault();
        event.stopPropagation();
        overrides.set(id, !hide);
        for (const match of nodes()) if (identify(match) === id) paint(match, id);
      };
      panel.append(button);
    }
    card.setAttribute('data-cf-hidden',String(hide)); card.append(panel); cards.set(card,{id,panel,signature});
  }
  async function scan() {
    if (busy) return; busy=true;
    try {
      updateWatch();
      const visible=nodes(), ids=[], disclosureIds=[];
      for (const card of visible) {
        const id=identify(card);
        if (!id) {const old=cards.get(card);old?.panel.remove();cards.delete(card);card.removeAttribute('data-cf-hidden');continue;}
        paint(card,id);
        const rect=card.getBoundingClientRect(), cached=results.get(id);
        if (settings.enabled && !disclosed.has(id) && rect.bottom > -500 && rect.top < innerHeight+1000) {
          disclosureIds.push(id);
          if (!cached || cached.next < Date.now()) ids.push(id);
        }
      }
      if (disclosureIds.length) void checkNearbyDisclosures(disclosureIds);
      if (ids.length) {
        const batch=[...new Set(ids)].slice(0,30);
        const response=await chrome.runtime.sendMessage({type:'lookup',ids:batch});
        for (const id of batch) {
          const result=response?.results?.[id] || {status:response?.error === 'not_configured' ? 'unknown' : 'offline'};
          results.set(id,{result,next:Date.now()+(result.status==='pending' ? 6000 : result.status==='analyzed' ? 3600000 : 30000)});
        }
        if(results.size>2000) for(const key of [...results.keys()].slice(0,1000)) results.delete(key);
        for (const card of nodes()) {const id=identify(card);if(id) paint(card,id);}
      }
    } catch { /* Extension reloads can invalidate the context. */ }
    finally {busy=false;}
  }
  function schedule(){clearTimeout(timer);timer=setTimeout(scan,180);}
  chrome.storage.local.get(Object.keys(defaults)).then(s=>{settings={...defaults,...s};scan();});
  chrome.storage.onChanged.addListener((changes,area)=>{if(area!=='local')return;for(const [k,v] of Object.entries(changes)) settings[k]=v.newValue ?? defaults[k];if(changes.endpoint || changes.token) results.clear();schedule();});
  new MutationObserver(records=>{if(records.some(r=>!r.target.closest?.('.cf-panel') && (r.type!=='childList' || [...r.addedNodes,...r.removedNodes].some(n=>!n.classList?.contains('cf-panel')))))schedule();}).observe(document.documentElement,{childList:true,subtree:true,attributes:true,characterData:true,attributeFilter:['href','video-id','aria-label']});
  document.addEventListener('yt-navigate-finish',schedule);
  addEventListener('scroll',schedule,{passive:true});
  setInterval(scan,6500);
})();
