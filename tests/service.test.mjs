import test from 'node:test';
import assert from 'node:assert/strict';
import {createService} from '../server/index.mjs';
import {analyzeVideo,validateAssessment} from '../server/analyzer.mjs';
import {endpointURL,defaults} from '../extension/policy.js';
const token='test-token-with-at-least-24-characters';
const assessment={accessible:true,category:'fully_generated',confidence:.98,visualPercent:98,audioPercent:null,evidence:['00:10: explicit generation disclosure and synthetic transitions.']};
async function service(t,options={}) {
  const s=await createService({token,...options});await new Promise(r=>s.server.listen(0,'127.0.0.1',r));
  t.after(async()=>{await s.drain();await new Promise(r=>s.server.close(r));});
  const base='http://127.0.0.1:'+s.server.address().port;
  return {...s,request:(body,authorization='Bearer '+token)=>fetch(base+'/v1/lookup',{method:'POST',headers:{'Content-Type':'application/json',Authorization:authorization},body:JSON.stringify(body)})};
}
test('unauthorized requests cannot trigger paid analysis',async t=>{
  let calls=0;const s=await service(t,{key:'mock',analyze:async()=>{calls++;return {};}});
  assert.equal((await s.request({ids:['abcdefghijk']},'Bearer wrong')).status,401);assert.equal(calls,0);
});
test('IDs are validated before processing; batches have a bound',async t=>{
  const s=await service(t);assert.equal((await s.request({ids:['https://evil.example']})).status,400);
  assert.equal((await s.request({ids:Array(31).fill('abcdefghijk')})).status,400);
  assert.equal((await s.request({ids:[null]})).status,400);
});
test('without provider key every video stays explicitly unassessed',async t=>{
  const s=await service(t);const r=await (await s.request({ids:['abcdefghijk']})).json();assert.equal(r.results.abcdefghijk.status,'disabled');
});
test('pending checks deduplicate, then return cached results',async t=>{
  let calls=0,release;const gate=new Promise(r=>release=r);
  const s=await service(t,{key:'mock',analyze:async()=>{calls++;await gate;return validateAssessment(assessment);}});
  const body={ids:['abcdefghijk','abcdefghijk']};
  assert.equal((await (await s.request(body)).json()).results.abcdefghijk.status,'pending');
  await s.request(body);release();await s.drain();
  assert.equal((await (await s.request(body)).json()).results.abcdefghijk.category,'fully_generated');assert.equal(calls,1);
});
test('provider failure is unknown, never human or AI classification',async t=>{
  const s=await service(t,{key:'mock',analyze:async()=>{throw new Error('provider failed');}});
  await s.request({ids:['abcdefghijk']});await s.drain();
  assert.equal((await (await s.request({ids:['abcdefghijk']})).json()).results.abcdefghijk.status,'unavailable');
});
test('daily cap bounds paid calls',async t=>{
  let calls=0;const s=await service(t,{key:'mock',dailyLimit:1,analyze:async()=>{calls++;return validateAssessment(assessment);}});
  const r=await (await s.request({ids:['abcdefghijk','12345678901']})).json();
  assert.equal(r.results['12345678901'].status,'unavailable');await s.drain();assert.equal(calls,1);
});
test('provider adapter sends a public YouTube URL with stateless storage',async()=>{
  const r=await analyzeVideo('abcdefghijk',{key:'mock',fetcher:async(url,opts)=>{
    assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/interactions');
    const body=JSON.parse(opts.body);assert.equal(body.store,false);assert.equal(body.input[1].uri,'https://www.youtube.com/watch?v=abcdefghijk');
    return {ok:true,json:async()=>({steps:[{type:'model_output',content:[{type:'text',text:JSON.stringify(assessment)}]}]})};
  }});assert.equal(r.visualPercent,100);assert.equal(r.audioPercent,null);
});
test('inaccessible videos and malformed assessments cannot create trusted labels',()=>{
  assert.equal(validateAssessment({...assessment,accessible:false}).status,'unavailable');
  assert.throws(()=>validateAssessment({...assessment,visualPercent:101}));
  assert.throws(()=>validateAssessment({...assessment,confidence:95}));
  assert.equal(validateAssessment({...assessment,evidence:[]}).category,'uncertain');
});
test('service origins disallow plaintext remote URLs, credentials and paths',()=>{
  assert.equal(endpointURL(defaults.endpoint),defaults.endpoint);assert.equal(endpointURL('https://example.com'),'https://example.com');
  for(const url of ['http://example.com','https://token@example.com','https://example.com/path','https://example.com/?key=secret'])assert.throws(()=>endpointURL(url));
});
