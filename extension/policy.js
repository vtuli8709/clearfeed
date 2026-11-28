export const defaults = {enabled:true, hideAllAI:false, reveal:false, endpoint:'http://127.0.0.1:8787', token:''};
export function endpointURL(value) {
  const u = new URL(value);
  if (u.username || u.password || u.search || u.hash || u.pathname !== '/') throw new Error('Use a service origin without a path.');
  if (u.protocol !== 'https:' && u.origin !== 'http://127.0.0.1:8787') throw new Error('Use HTTPS, or http://127.0.0.1:8787 for local setup.');
  return u.origin;
}
