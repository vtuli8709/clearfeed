import {defaults,endpointURL} from './policy.js';
const chrome = globalThis.chrome || globalThis.browser;
const values={...defaults,...await chrome.storage.local.get(Object.keys(defaults))};
for (const key of ['enabled','hideAllAI','reveal']) {const el=document.getElementById(key);el.checked=values[key];el.onchange=()=>chrome.storage.local.set({[key]:el.checked});}
document.getElementById('endpoint').value=values.endpoint;
document.getElementById('token').value=values.token;
document.getElementById('connection').onsubmit=async e=>{
  e.preventDefault();const status=document.getElementById('status');
  try {
    const endpoint=endpointURL(document.getElementById('endpoint').value.trim()), token=document.getElementById('token').value.trim();
    if (!token) throw new Error('Enter your service access token.');
    if (endpoint.startsWith('https:') && !await chrome.permissions.request({origins:[endpoint+'/*']})) throw new Error('Service permission was declined.');
    await chrome.storage.local.set({endpoint,token});
    status.textContent='Saved. Checking connection…';
    const r=await fetch(endpoint+'/health',{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(8000),credentials:'omit',redirect:'error'});
    if(!r.ok)throw new Error(r.status===401?'Access token rejected.':'Service unavailable.');
    const health=await r.json();status.textContent=health.analysisEnabled?'Connected. Video analysis is enabled.':'Connected. Add GEMINI_API_KEY on the server to enable video analysis.';
  } catch(err) {status.textContent=err.message;}
};
