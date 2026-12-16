// Local delivery intentionally keeps only identifiers in memory. D1 leases and
// the recovery sweep own the work, including recovery after a preview restart.
export function localDraftQueue(consume,{batchSize=5,concurrency=4}={}){
  const pending=[];
  let active=0;
  function pump(){
    while(active<concurrency && pending.length){
      const messages=pending.splice(0,batchSize);
      active++;
      Promise.resolve().then(()=>consume({messages})).catch(()=>{
        for(const m of messages)m.retry({delaySeconds:125});
      }).finally(()=>{active--;pump();});
    }
  }
  async function send({id},{delaySeconds=0}={}){
    const enqueue=()=>{
      let handled=false;
      pending.push({body:{id},ack(){handled=true;},retry(opts){
        if(!handled){handled=true;send({id},opts);}
      }});
      setImmediate(pump);
    };
    if(delaySeconds)setTimeout(enqueue,delaySeconds*1000).unref();
    else enqueue();
  }
  return {send,sendBatch:items=>Promise.all(items.map(item=>send(item.body)))};
}
