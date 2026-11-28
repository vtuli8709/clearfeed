import http from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {readFile,mkdir,writeFile,rename} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {analyzeVideo,ID} from './analyzer.mjs';

export async function createService({token,key,model,analyze=analyzeVideo,dataDir,dailyLimit=100,maxQueue=200}={}) {
  if(typeof token!=='string' || token.length<24)throw new Error('Service token must be at least 24 characters');
  let cache={},budget={day:'',used:0},writing=Promise.resolve();
  if(dataDir){await mkdir(dataDir,{recursive:true});try{const saved=JSON.parse(await readFile(resolve(dataDir,'cache.json'),'utf8'));cache=saved.cache || {};budget=saved.budget || budget;}catch(err){if(err.code!=='ENOENT')throw err;}}
  const queue=[],pending=new Set();let active=0;
  function persist(){if(!dataDir)return Promise.resolve();writing=writing.catch(()=>{}).then(async()=>{await writeFile(resolve(dataDir,'cache.tmp'),JSON.stringify({cache,budget}));await rename(resolve(dataDir,'cache.tmp'),resolve(dataDir,'cache.json'));});return writing;}
  function fresh(id){const item=cache[id];return item && item.expires>Date.now() ? item.result : null;}
  async function work(){
    if(active || !queue.length)return;active++;
    const id=queue.shift();
    try {
      await persist(); // Persist budget before any paid request.
      const result=await analyze(id,{key,model});
      cache[id]={result,expires:Date.now()+(result.status==='analyzed'?7*86400000:300000)};
    } catch {cache[id]={result:{status:'unavailable'},expires:Date.now()+300000};}
    finally {pending.delete(id);active--;for(const [k,v] of Object.entries(cache))if(v.expires<Date.now())delete cache[k];await persist().catch(()=>{});work();}
  }
  function lookup(id){
    if(fresh(id))return fresh(id);
    if(!key)return {status:'disabled'};
    if(pending.has(id))return {status:'pending'};
    const day=new Date().toISOString().slice(0,10);if(budget.day!==day)budget={day,used:0};
    if(budget.used>=dailyLimit || pending.size>=maxQueue)return {status:'unavailable'};
    budget.used++;pending.add(id);queue.push(id);void work();return {status:'pending'};
  }
  function authorized(value){const got=Buffer.from(value || ''),want=Buffer.from('Bearer '+token);return got.length===want.length && timingSafeEqual(got,want);}
  const server=http.createServer(async(req,res)=>{
    const send=(code,value)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
    if(!authorized(req.headers.authorization))return send(401,{error:'unauthorized'});
    if(req.method==='GET' && req.url==='/health')return send(200,{ok:true,analysisEnabled:!!key});
    if(req.method!=='POST' || req.url!=='/v1/lookup')return send(404,{error:'not_found'});
    if(!req.headers['content-type']?.startsWith('application/json'))return send(415,{error:'json_required'});
    try {
      let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>8192)return send(413,{error:'too_large'});}
      const data=JSON.parse(body);
      if(!Array.isArray(data.ids) || data.ids.length>30 || data.ids.some(id=>typeof id!=='string' || !ID.test(id)))return send(400,{error:'invalid_ids'});
      send(200,{results:Object.fromEntries([...new Set(data.ids)].map(id=>[id,lookup(id)]))});
    }catch {send(400,{error:'invalid_request'});}
  });
  server.requestTimeout=15000;server.headersTimeout=10000;
  return {server,drain:async()=>{while(active || queue.length)await new Promise(r=>setTimeout(r,10));await writing;}};
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const host=process.env.HOST || '127.0.0.1',port=Number(process.env.PORT || 8787);
  if(host!=='127.0.0.1' && !process.env.CLEARFEED_TOKEN)throw new Error('Set CLEARFEED_TOKEN before exposing the service');
  const token=process.env.CLEARFEED_TOKEN || randomBytes(32).toString('hex');
  const dailyLimit=Number(process.env.DAILY_ANALYSIS_LIMIT || 100);
  if(!Number.isInteger(dailyLimit) || dailyLimit<1)throw new Error('Invalid DAILY_ANALYSIS_LIMIT');
  const {server}=await createService({token,key:process.env.GEMINI_API_KEY,model:process.env.GEMINI_MODEL,dataDir:fileURLToPath(new URL('./data/',import.meta.url)),dailyLimit});
  server.listen(port,host,()=>{console.log('Clearfeed listening on http://'+host+':'+port);if(!process.env.CLEARFEED_TOKEN)console.log('Temporary extension access token (changes on restart): '+token);console.log(process.env.GEMINI_API_KEY?'Video analysis enabled.':'Setup needed: set GEMINI_API_KEY to enable video analysis.');});
}
