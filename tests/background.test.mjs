import test from 'node:test';
import assert from 'node:assert/strict';
test('extension worker accepts only YouTube tabs and transmits IDs without page metadata',async t=>{
  let listener,request;
  const originalFetch=globalThis.fetch;
  globalThis.chrome={runtime:{onMessage:{addListener:fn=>listener=fn}},storage:{local:{get:async()=>({token:'service-token',endpoint:'http://127.0.0.1:8787'})}}};
  globalThis.fetch=async(url,opts)=>{request={url,opts};return {ok:true,json:async()=>({results:{abcdefghijk:{status:'pending'}}})};};
  t.after(()=>{globalThis.fetch=originalFetch;delete globalThis.chrome;});
  await import('../extension/background.js');
  assert.equal(listener({type:'lookup',ids:['abcdefghijk']},{tab:{url:'https://evil.example/'}},()=>{}),undefined);
  assert.equal(request,undefined);
  const response=await new Promise(resolve=>listener({type:'lookup',ids:['abcdefghijk','abcdefghijk','invalid'],title:'PRIVATE TITLE'}, {tab:{url:'https://www.youtube.com/'}},resolve));
  assert.deepEqual(JSON.parse(request.opts.body),{ids:['abcdefghijk']});
  assert.equal(request.opts.credentials,'omit');assert.equal(request.opts.redirect,'error');
  assert.equal(request.opts.headers.Authorization,'Bearer service-token');assert.equal(response.results.abcdefghijk.status,'pending');
});
