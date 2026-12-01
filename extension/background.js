import {hasWatchDisclosure} from './disclosure.js';
import {defaults, endpointURL} from './policy.js';
const chrome = globalThis.chrome || globalThis.browser;
const disclosureCache = new Map();
let watchQueue = Promise.resolve();

function checkDisclosure(id) {
  const cached = disclosureCache.get(id);
  if (cached && cached.expires > Date.now()) return cached.result;
  const result = watchQueue.then(async () => {
    try {
      const response = await fetch('https://www.youtube.com/watch?v=' + id + '&hl=en', {
        credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(3500)
      });
      return response.ok && hasWatchDisclosure(await response.text());
    } catch { return false; }
  });
  watchQueue = result;
  if (disclosureCache.size >= 300) disclosureCache.delete(disclosureCache.keys().next().value);
  disclosureCache.set(id, {result, expires: Date.now() + 300000});
  return result;
}

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (!['lookup', 'disclosures'].includes(msg?.type) || !sender.tab?.url?.startsWith('https://www.youtube.com/')) return;
  (async () => {
    const ids = [...new Set(Array.isArray(msg.ids) ? msg.ids : [])].filter(id => typeof id === 'string' && /^[\w-]{11}$/.test(id)).slice(0,30);
    const s = {...defaults, ...await chrome.storage.local.get(Object.keys(defaults))};
    if (msg.type === 'disclosures') {
      if (!s.enabled) return {ids: []};
      const checked = ids.slice(0, 4);
      const matches = await Promise.all(checked.map(checkDisclosure));
      return {ids: checked.filter((_, index) => matches[index])};
    }
    if (!s.enabled || !s.token) return {error:'not_configured'};
    const endpoint = endpointURL(s.endpoint);
    const r = await fetch(endpoint+'/v1/lookup', {method:'POST', headers:{'Content-Type':'application/json','Authorization':'Bearer '+s.token}, body:JSON.stringify({ids}), signal:AbortSignal.timeout(12000), credentials:'omit', redirect:'error'});
    if (!r.ok) return {error:r.status === 401 ? 'unauthorized' : 'service_unavailable'};
    return await r.json();
  })().then(respond, () => respond({error:'service_unavailable'}));
  return true;
});
