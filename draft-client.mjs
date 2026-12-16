// Only retry same-origin workspace reads. Search, paid model calls and mutations
// are never replayed, even if the connection closed before the response arrived.
export async function workspaceFetch(path,options={},transport=fetch){
  if((options.method || "GET")!=="GET" || !/^\/api\/(?:account|resume-projects)(?:\?|$)/.test(path))
    return transport(path,options);
  try{
    const result=await transport(path,options);
    if(![502,503,504].includes(result.status) || result.headers.has("Retry-After"))return result;
    await result.body?.cancel().catch(()=>{});
  }catch(error){
    if(!(error instanceof TypeError) || options.signal?.aborted)throw error;
  }
  await new Promise(resolve=>setTimeout(resolve,300+Math.random()*400));
  options.signal?.throwIfAborted();
  return transport(path,options);
}

// Older deployments can reply synchronously. Never resubmit the original on poll failures.
export async function draftFetch(path,options){
  const headers=new Headers(options.headers);
  headers.set("Prefer","respond-async");
  const first=await fetch(path,{...options,headers});
  if(first.status!==202)return first;
  const {id}=await first.json();
  if(!/^[a-f0-9-]{36}$/.test(id))throw Error("Invalid draft receipt.");
  headers.delete("Prefer");
  const query=(kind,signal)=>fetch(path+"?status=1",{method:"POST",headers,signal,body:JSON.stringify({kind,id})});
  const signal=options.signal?AbortSignal.any([options.signal,AbortSignal.timeout(150000)]):AbortSignal.timeout(150000);
  let wait=350,retries=0;
  try{
    while(!signal.aborted){
      await new Promise(resolve=>setTimeout(resolve,wait));
      if(signal.aborted)break;
      try{
        const result=await query("queue_status",signal);
        if(result.status!==202){
          if(result.ok)query("queue_cancel",AbortSignal.timeout(4000)).catch(()=>{});
          return result;
        }
        retries=0;
      }catch(error){if(signal.aborted||++retries>2)throw error;}
      wait=Math.min(2000,wait*1.5);
    }
    throw signal.reason;
  }finally{
    if(signal.aborted)query("queue_cancel",AbortSignal.timeout(4000)).catch(()=>{});
  }
}
