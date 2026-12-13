// Bundled @wllama/wllama 2.3.7 (MIT, see wllama-LICENSE.txt).
// Only model bytes are fetched. Never put a prompt in a request.
import {Wllama} from './wllama.js';
// The library resolves its WASM URL relative to document.baseURI, even in a dedicated worker.
self.document = {baseURI:import.meta.url};
const bytes = 491400032;
const sha = '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db';
const urls = [
  'https://modelscope.cn/models/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/master/qwen2.5-0.5b-instruct-q4_k_m.gguf',
  'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf'
];
const cacheName='motor-qwen25-74a4da8c';
// Keep completed ranges even across tab closes and browser restarts. No
// questions or chat history are stored with weights. Order by byte offset.
const stride=8388608;
const offsets=Array.from({length:Math.ceil(bytes/stride)},(_,i)=>i*stride);
const endOf=start=>Math.min(start+stride,bytes);
function openDB(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(cacheName,1);
    request.onupgradeneeded=()=>request.result.createObjectStore('weights');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
async function loadParts(db){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('weights'),store=tx.objectStore('weights');
    const keys=store.getAllKeys(),values=store.getAll();
    tx.oncomplete=()=>resolve(new Map(keys.result.map((k,i)=>[k,values.result[i]])));
    tx.onabort=()=>reject(tx.error);
  });
}
function storePart(db,offset,blob){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('weights','readwrite'),store=tx.objectStore('weights');
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
    if(blob)store.put(blob,offset);else store.clear();
  });
}
const status=text=>postMessage({type:'status',text});
let model=null;
async function valid(blob){
  if(blob?.size!==bytes)return false;
  status('正在核对模型文件…');
  const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')===sha;
}
async function download(url,start,progress){
  const controller=new AbortController();
  let timer;
  const watch=()=>{clearTimeout(timer);timer=setTimeout(()=>controller.abort(),32000)};
  const end=endOf(start);
  try{
    watch();
    const res=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal,
      cache:'no-store',headers:{Range:'bytes='+start+'-'+(end-1)}});
    if(res.status!==206||!res.body)throw Error('range');
    const range=res.headers.get('content-range');
    if(range&&range!=='bytes '+start+'-'+(end-1)+'/'+bytes)throw Error('range');
    let received=0;
    const stream=res.body.pipeThrough(new TransformStream({transform(chunk,output){
      watch();received+=chunk.length;
      if(received>end-start)throw Error('length');
      progress(start,received);output.enqueue(chunk);
    }}));
    const blob=await new Response(stream).blob();
    if(blob.size!==end-start)throw Error('length');
    return blob;
  }finally{clearTimeout(timer);controller.abort()}
}
async function weights(){
  let db,parts=new Map();
  try{db=await openDB();parts=await loadParts(db)}catch{}
  try{
    let saved=!!db;
    for(const start of offsets)if(parts.get(start)?.size!==endOf(start)-start)parts.delete(start);
    for(let pass=0;pass<2;pass++){
      const queue=offsets.filter(start=>!parts.has(start));
      const sizes=new Map(offsets.map(start=>[start,parts.get(start)?.size||0]));
      let previous=-1;
      function progress(offset,n){
        sizes.set(offset,n);
        const total=Array.from(sizes.values()).reduce((a,b)=>a+b,0);
        const mb=Math.floor(total/1000000);
        if(mb!==previous){
          status('下载千问模型　'+mb+' / 491 MB　'+Math.floor(100*total/bytes)+'%');
          previous=mb;
        }
      }
      if(queue.length)status(parts.size?'正在继续下载模型…':'正在连接模型下载站…');
      const disabled=new Set();
      async function lane(i){
        while(queue.length){
          const start=queue.shift();
          let blob;
          for(let attempt=0;attempt<3;attempt++){
            const src=urls[(i+attempt+pass)%urls.length];
            if(disabled.has(src)&&disabled.size<urls.length&&attempt<2)continue;
            try{blob=await download(src,start,progress);break}
            catch{disabled.add(src);progress(start,0)}
          }
          if(!blob)throw Error('download');
          if(saved){
            try{await storePart(db,start,blob)}catch{saved=false}
          }
          parts.set(start,blob);
        }
      }
      await Promise.all(Array.from({length:Math.min(4,queue.length)},(_,i)=>lane(i)));
      const whole=new Blob(offsets.map(k=>parts.get(k)));
      if(await valid(whole)){
        postMessage({type:'cache',saved});return whole;
      }
      parts.clear();if(db)await storePart(db);
      status('文件校验失败，正在重新获取模型…');
    }
    throw Error('download');
  }finally{db?.close()}
}
async function ready(){
  if(model)return;
  if(!self.isSecureContext||!self.crypto?.subtle||!self.WebAssembly)throw Error('unsupported');
  const init=async()=>{
    if(model)return;
    const blob=await weights();
    status('正在本机载入千问…');
    const log=()=>{};
    const llm=new Wllama({'single-thread/wllama.wasm':new URL('./wllama.wasm',import.meta.url).href},
      {suppressNativeLog:true,logger:{debug:log,log,info:log,warn:log,error:log}});
    await llm.loadModel([blob],{n_ctx:3072,n_batch:256,n_threads:1,seed:2026});
    model=llm;
  };
  if(navigator.locks){
    status('正在检查本机模型…');
    await navigator.locks.request(cacheName,init);
  }else await init();
}
self.onmessage=async ({data})=>{
  try{
    await ready();
    status(data.stage);
    const grammar=data.choices?.length?
      'root ::= '+data.choices.map(x=>JSON.stringify(x)).join(' | '):undefined;
    const prompt=data.prompt;
    const n=(await model.tokenize(prompt,true)).length;
    if(n>2950)throw Error('length');
    const text=await model.createCompletion(prompt,{
      nPredict:Math.min(3050-n,data.limit||220),useCache:true,stopTokens:[151643,151645],
      sampling:{temp:grammar?0:0.25,top_p:0.85,top_k:24,penalty_repeat:1.12,grammar},
      onNewToken:(_id,_piece,out,{abortSignal})=>{
        if(out.includes('<|im_')||/(.{9,48})\1\1/u.test(out.slice(-180)))abortSignal();
        if(data.stream&&!out.endsWith('\ufffd'))postMessage({type:'text',text:out});
      }
    });
    postMessage({type:'done',text});
  }catch(err){
    postMessage({type:'error',code:['download','length','unsupported'].includes(err.message)?err.message:'init'});
    console.warn('MotorAgent',err.name,err.message?.split('\n')[0]?.slice(0,160));
  }
};
