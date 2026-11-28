import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {JSDOM} from 'jsdom';
const script=await readFile(new URL('../extension/content.js',import.meta.url),'utf8');
async function fixture(t,html,results,config={},url='https://www.youtube.com/') {
  const dom=new JSDOM(html,{url,runScripts:'outside-only'});const w=dom.window;
  let listener;const requests=[];
  w.chrome={storage:{local:{get:async()=>config},onChanged:{addListener:fn=>listener=fn}},runtime:{sendMessage:async msg=>{if (msg.type === "lookup") requests.push(msg);return msg.type === "disclosures" ? {ids: config.nativeIds ?? []} : {results};}}};
  w.eval(script);await new Promise(r=>setTimeout(r,30));t.after(()=>w.close());
  return {w,requests,change:s=>listener(Object.fromEntries(Object.entries(s).map(([k,v])=>[k,{newValue:v}])),'local')};
}
const generated={status:'analyzed',category:'fully_generated',confidence:.98,visualPercent:95,audioPercent:null,evidence:['<img src=x onerror=alert(1)>']};
test('nested feed cards get one badge, hide and restore before clicking',async t=>{
  const {w}=await fixture(t,'<ytd-rich-item-renderer><yt-lockup-view-model><a href="/watch?v=abcdefghijk">A video</a></yt-lockup-view-model></ytd-rich-item-renderer>',{abcdefghijk:generated});
  const card=w.document.querySelector('ytd-rich-item-renderer');assert.equal(card.dataset.cfHidden,'false');assert.equal(w.document.querySelectorAll('.cf-panel').length,1);
  assert.equal(w.document.querySelector('.cf-panel img'),null);assert.match(w.document.querySelector('.cf-panel').textContent,/Likely AI-generated/);
  card.querySelector('button').click();assert.equal(card.dataset.cfHidden,'true');
  card.querySelector('button').click();assert.equal(card.dataset.cfHidden,'false');assert.equal(card.querySelector('a').getAttribute('href'),'/watch?v=abcdefghijk');
});
test('partial AI video stays visible with a label',async t=>{
  const {w}=await fixture(t,'<ytd-video-renderer><a href="/watch?v=abcdefghijk">Mixed</a></ytd-video-renderer>',{abcdefghijk:{...generated,category:'partial',visualPercent:40,audioPercent:100}});
  const card=w.document.querySelector('ytd-video-renderer');assert.equal(card.dataset.cfHidden,'false');assert.match(card.textContent,/Likely partial AI use/);assert.equal(card.querySelector('button').textContent,'Hide video');
});
test('recycled cards lose prior hidden state and are analyzed again',async t=>{
  const {w}=await fixture(t,'<ytd-video-renderer><a href="/watch?v=abcdefghijk">First</a></ytd-video-renderer>',{abcdefghijk:generated,'12345678901':{status:'pending'}},{hideAllAI:true});
  const card=w.document.querySelector('ytd-video-renderer');card.querySelector('a').href='/watch?v=12345678901';
  await new Promise(r=>setTimeout(r,250));assert.equal(card.hasAttribute('data-cf-hidden'),false);assert.equal(card.querySelector('.cf-panel'),null);
});
test('disabling filter restores hidden cards and removes badges',async t=>{
  const {w,change}=await fixture(t,'<ytd-video-renderer><a href="/watch?v=abcdefghijk">Video</a></ytd-video-renderer>',{abcdefghijk:generated});
  change({enabled:false});await new Promise(r=>setTimeout(r,250));assert.equal(w.document.querySelector('.cf-panel'),null);assert.equal(w.document.querySelector('[data-cf-hidden="true"]'),null);
});
test('Shorts are identified and unknown results are never hidden',async t=>{
  const {w,requests}=await fixture(t,'<ytm-shorts-lockup-view-model><a href="/shorts/abcdefghijk">Short</a></ytm-shorts-lockup-view-model>',{abcdefghijk:{status:'unavailable'}});
  assert.deepEqual([...requests[0].ids],['abcdefghijk']);assert.equal(w.document.querySelector('[data-cf-hidden="true"]'),null);assert.equal(w.document.querySelector('.cf-panel'),null);
});

test('native watch disclosure enables playback blocking and restore without analysis', async t => {
  const html = '<ytd-watch-flexy video-id="abcdefghijk"><div id="movie_player"><video></video></div><ytd-watch-metadata><div id="title"><h1>Example</h1><button>AI</button></div></ytd-watch-metadata></ytd-watch-flexy>';
  const {w,requests} = await fixture(t,html,{}, {hideAllAI:true},'https://www.youtube.com/watch?v=abcdefghijk');
  const video = w.document.querySelector('video');
  assert.equal(video.hasAttribute('data-cf-blocked'),true);
  assert.match(w.document.querySelector('.cf-panel').textContent,/YouTube labeled this video as AI-generated or altered/);
  assert.equal(requests.length,0);
  w.document.querySelector('.cf-panel button').click();
  assert.equal(video.hasAttribute('data-cf-blocked'),false);
});

test('watch disclosure works with plain chip markup and no video-id attribute', async t => {
  const html = '<ytd-watch-flexy><div id="movie_player"><video></video></div><ytd-watch-metadata><h1>Example</h1><yt-custom-disclosure>AI</yt-custom-disclosure></ytd-watch-metadata></ytd-watch-flexy>';
  const {w} = await fixture(t,html,{}, {hideAllAI:true},'https://www.youtube.com/watch?v=abcdefghijk');
  assert.match(w.document.querySelector('.cf-panel').textContent,/YouTube labeled this video as AI-generated or altered/);
  assert.equal(w.document.querySelector('video').hasAttribute('data-cf-blocked'),true);
});

test('background disclosure labels a channel card before it is clicked', async t => {
  const {w} = await fixture(t, '<ytd-rich-item-renderer><a href="/watch?v=abcdefghijk">Video</a></ytd-rich-item-renderer>', {}, {nativeIds:['abcdefghijk']});
  await new Promise(r=>setTimeout(r,250));
  assert.match(w.document.querySelector('.cf-panel').textContent,/YouTube labeled this video as AI-generated or altered/);
  assert.equal(w.location.pathname,'/');
});
