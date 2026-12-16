export const AI_TIERS = Object.freeze(["FAST","STANDARD","PREMIUM"]);
const limits = {
  FAST:{timeoutMs:8000,maxTokens:300},
  STANDARD:{timeoutMs:15000,maxTokens:1200},
  PREMIUM:{timeoutMs:25000,maxTokens:2200},
};
const taskTiers = {
  resume_edit_evidence:"FAST", section_plan:"FAST", cover_review:"FAST", cv_search_profile:"FAST",
  language_detection:"FAST", posting_keywords:"FAST", posting_company:"FAST", posting_title:"FAST",
  posting_extraction:"FAST", target_language_check:"FAST", gender_tag_cleanup:"FAST", metadata_cleanup:"FAST",
  resume_import:"STANDARD", translate:"STANDARD", translation:"STANDARD", cover_block:"STANDARD",
  summary:"STANDARD", summary_first_person:"STANDARD", bullets:"STANDARD", suggest_rewrites:"STANDARD", section_alternative:"STANDARD",
  section:"STANDARD", section_edits:"STANDARD", project_description_review:"STANDARD", ats_review:"STANDARD",
  experience:"PREMIUM", projects:"PREMIUM", cover_letter:"PREMIUM", interview:"PREMIUM", resume:"PREMIUM", legacy:"PREMIUM",
};
const aliases = {cover_draft:"cover_letter",interview_prep:"interview"};
const coreLanguages = new Set(["en","de","fr","es","nl","it","pl","pt"]);
const setting = value => typeof value==="string" ? value.trim() : "";
const key = name => name.toUpperCase().replace(/[^A-Z0-9]+/g,"_");

function positiveInteger(value,fallback){
  const number=Number(value);
  return Number.isSafeInteger(number) && number>0?number:fallback;
}

function difficulty(ctx,task){
  const {env={}}=ctx;
  if(ctx.retry)return "manual_retry";
  if(ctx.cvLength>12000)return "long_cv";
  if(ctx.postingLength>8000)return "long_posting";
  if(task!=="ats_review" && ctx.units?.length>positiveInteger(env.AI_ESCALATE_UNITS,10))return "large_section";
  if(ctx.units?.some(unit=>(unit.source?.length || 0)>positiveInteger(env.AI_ESCALATE_UNIT_CHARS,900)))return "long_unit";
  const language=setting(ctx.language).toLowerCase().split("-")[0];
  if(language && !["auto","original","und"].includes(language) && !coreLanguages.has(language))return "non_core_language";
  return "";
}

export function routeModel(task,ctx={}){
  const {env={},previous,reason:requestedReason}=ctx;
  // Interview chat is opt-in to a specific provider. Never escalate or
  // forward application context to a fallback model.
  if(task==="interview_chat"){
    if(previous || env.AI_TIER_STANDARD_ENABLED==="0")return null;
    return {task,tier:"STANDARD",model:"openai:gpt-6-luna",...limits.STANDARD,
      escalated:false,reason:"",fallbacks:[]};
  }
  task=aliases[task] || task;
  const known=Object.hasOwn(taskTiers,task);
  let base=known?taskTiers[task]:"STANDARD";
  if(task==="cover_letter" && ctx.automaticCover)base="STANDARD";
  if(task==="ats_review" && ctx.units?.length>8)base="PREMIUM";
  // A long project description may combine the mechanism, user workflow
  // and intended outcome. Verify all of them against the same source.
  if(task==="project_description_review" && ctx.units?.some(u=>u.field==="description" && u.source?.length>300))base="PREMIUM";
  if(["section","section_edits"].includes(task) && ctx.units?.length!==1 && ["experience","projects"].includes(ctx.type))
    base=env.AI_TIER_SECTION_EDITS==="STANDARD"?"STANDARD":"PREMIUM";
  const reason=task==="resume_edit_evidence" && ctx.atsOptimization?"":
    previous?(previous.escalated?"":requestedReason):ctx.skipDifficulty?"":difficulty(ctx,task);
  const index=AI_TIERS.indexOf(previous?.tier || base);
  if(previous && (!reason || index>=AI_TIERS.length-1))return null;
  const escalate=Boolean(reason && index<AI_TIERS.length-1);
  const tier=AI_TIERS.slice(index+(escalate?1:0)).find(name=>env["AI_TIER_"+name+"_ENABLED"]!=="0");
  if(!tier)return null;
  const defaultModel=setting(ctx.defaultModel ?? env.MODEL_API_MODEL);
  const reviewOverride=task==="resume_edit_evidence"?setting(env.AI_REVIEW_MODEL):"";
  const override=setting(env["AI_MODEL_"+key(task)]);
  const tierModel=setting(env["AI_MODEL_"+tier]) || defaultModel;
  const keepDraftModel=task.startsWith("posting_") && !setting(env.AI_MODEL_FAST);
  const model=(!previous && tier===AI_TIERS[index+(escalate?1:0)] && override) ||
    (!previous && tier===base && reviewOverride) || (known && !keepDraftModel?tierModel:defaultModel);
  if(!model)return null;
  const fallbacks=setting(env["AI_FALLBACK_"+tier]) || (ctx.automaticCover && task==="cover_letter"?setting(env.AI_FALLBACK_PREMIUM):
    ctx.automaticCover && task==="cover_review"?setting(env.AI_MODEL_STANDARD):"");
  return {task,tier,model,escalated:Boolean(previous?.escalated || escalate),reason:escalate?reason:"",
    ...limits[tier],...(task==="cover_letter" && {timeoutMs:15000}),
    fallbacks:fallbacks.split(",").map(value=>value.trim()).filter(Boolean)};
}

export function atsReviewDeadlines(context,now=Date.now()){
  const draftMs=routeModel("ats_review",context)?.timeoutMs ?? limits.STANDARD.timeoutMs;
  const reviewMs=routeModel("resume_edit_evidence",{...context,atsOptimization:true})?.timeoutMs ?? limits.FAST.timeoutMs;
  // Both phases share one deadline, with a window for evidence review and provider fallback.
  const draft=now+draftMs+7500;
  return {draft,review:draft+reviewMs+4000};
}

export class ModelUnavailable extends Error {
  constructor(message,status=503,retryAfter){
    super(message);this.name="ModelUnavailable";this.status=status;this.retryAfter=retryAfter;
  }
}

// Backpressure occurs before any provider request or D1 budget reservation.
// Do not retry it against another model on the same saturated tier.
export class ModelQueueBusy extends ModelUnavailable {
  constructor(tier,reason){
    super("AI is busy. Please try again in a moment.",503,"2");
    this.code="AI_QUEUE_BUSY";
    this.tier=tier;
    this.reason=reason;
  }
}

export function retryAfterMs(value,now=Date.now()){
  if(!value)return 0;
  const seconds=Number(value);
  if(Number.isFinite(seconds))return Math.max(0,seconds*1000);
  return Math.max(0,Date.parse(value)-now) || 0;
}

function wait(ms,signal){
  return new Promise((resolve,reject)=>{
    if(signal?.aborted){reject(signal.reason);return;}
    const timer=setTimeout(()=>{signal?.removeEventListener("abort",cancel);resolve();},ms);
    function cancel(){clearTimeout(timer);reject(signal.reason);}
    signal?.addEventListener("abort",cancel,{once:true});
  });
}

export function createModelRunner({now=Date.now,sleep=wait,random=Math.random}={}){
  const breakers=new Map(), slots=new Map();
  function circuitOpen(model){
    const state=breakers.get(model);
    if(!state)return false;
    if(state.until>now())return true;
    if(state.until || !state.failures.some(time=>now()-time<60000))breakers.delete(model);
    return false;
  }
  function failure(model){
    const state=breakers.get(model) || {until:0,failures:[]};
    if(state.until>now())return;
    state.failures=state.failures.filter(time=>now()-time<60000);
    state.failures.push(now());
    if(state.failures.length>=5)state.until=now()+120000;
    breakers.set(model,state);
  }
  async function queued(route,env,deadline,signal,operation){
    const {tier,queuedAt}=route;
    const cap=positiveInteger(env["AI_CONCURRENCY_"+tier],8);
    const slot=slots.get(tier) || {active:0,queue:[]};
    if(signal?.aborted)throw signal.reason;
    slots.set(tier,slot);
    const expires=Math.min(deadline,queuedAt+positiveInteger(env.AI_QUEUE_WAIT_MS,5000));
    if(slot.active<cap && !slot.queue.length)slot.active++;
    else {
      const configured=env["AI_QUEUE_LIMIT_"+tier];
      const limit=String(configured).trim()==="0"?0:positiveInteger(configured,cap*4);
      if(slot.queue.length>=limit)throw new ModelQueueBusy(tier,"full");
      const waitMs=expires-now();
      if(waitMs<=0)throw new ModelQueueBusy(tier,"expired");
      await new Promise((resolve,reject)=>{
        const ticket={cap,grant(){cleanup();slot.active++;resolve();}};
        const timer=setTimeout(()=>drop(new ModelQueueBusy(tier,"expired")),Math.ceil(waitMs));
        function cleanup(){
          clearTimeout(timer);
          signal?.removeEventListener("abort",cancel);
        }
        function drop(error){
          const index=slot.queue.indexOf(ticket);
          if(index<0)return;
          slot.queue.splice(index,1);
          cleanup();
          reject(error);
        }
        function cancel(){drop(signal.reason);}
        signal?.addEventListener("abort",cancel,{once:true});
        slot.queue.push(ticket);
      });
    }
    try{
      // The slot can have been granted just as a disconnect or timer fired.
      if(signal?.aborted)throw signal.reason;
      if(expires<=now())throw new ModelQueueBusy(tier,"expired");
      route.queueMs=now()-queuedAt;
      return await operation();
    }finally{
      slot.active--;
      while(slot.queue.length && slot.active<slot.queue[0].cap)slot.queue.shift().grant();
      if(!slot.active && !slot.queue.length)slots.delete(tier);
    }
  }
  async function run(task,ctx,{request,signal,deadline=Infinity,onEscalate=()=>{},modelKey=model=>model,attemptLimit=Infinity,preferFallback=false,assess,onAccepted}){
    let route=routeModel(task,ctx);
    if(!route)throw new ModelUnavailable("AI task is disabled or has no model.");
    let remainingAttempts=attemptLimit;
    let priorQualityResult;
    let steppedBack=false;
    while(route){
      if(route.reason)onEscalate(route);
      const {env={}}=ctx;
      // A quality retry follows a completed draft and evidence review. When
      // little drafting time remains, avoid splitting it across three calls.
      // The caller already reserved a separate window for the next review.
      const shortQualityRetry=task==="section_edits" && route.reason==="quality" &&
        priorQualityResult && deadline-now()<12000;
      const seen=new Set();
      const candidates=(preferFallback?[...route.fallbacks,route.model]:[route.model,...route.fallbacks]).filter(model=>{
        const identity=modelKey(model);
        if(seen.has(identity))return false;
        seen.add(identity);return true;
      });
      let last=new ModelUnavailable("No drafting model is currently available.");
      let nextRoute=null;
      for(const [index,model] of candidates.entries()){
        const identity=modelKey(model);
        if(circuitOpen(identity))continue;
        const hasFallback=remainingAttempts>1 && index<candidates.length-1;
        const fallbackWindow=hasFallback && !shortQualityRetry?Math.min(6500,(deadline-now())/3):0;
        const candidateDeadline=deadline-Math.max(0,fallbackWindow);
        for(let attempt=0;attempt<2;attempt++){
          if(signal?.aborted)throw signal.reason;
          if(deadline<=now()){
            if(priorQualityResult)return priorQualityResult.value;
            throw new DOMException("Drafting deadline reached","TimeoutError");
          }
          const current={...route,model,fallbackUsed:model!==route.model,queuedAt:now()};
          let assessing=false;
          try{
            if(remainingAttempts<=0)throw last;
            const remaining=candidateDeadline-now();
            if(remaining<=0)break;
            remainingAttempts--;
            let result=await queued(current,env,candidateDeadline,signal,async()=>{
              // Earlier requests may have opened this circuit while we waited.
              if(circuitOpen(identity))throw new ModelUnavailable("Drafting model temporarily unavailable.");
              const timeLeft=candidateDeadline-now();
              if(timeLeft<=0)throw new ModelQueueBusy(current.tier,"expired");
              const queueSignal=Number.isFinite(timeLeft)?AbortSignal.any([...(signal?[signal]:[]),AbortSignal.timeout(Math.ceil(timeLeft))]):signal;
              const retryWindow=hasFallback && !shortQualityRetry && attempt===0 && timeLeft<current.timeoutMs+2500?Math.min(2500,timeLeft/3):0;
              try{
                return await request(current,Math.min(current.timeoutMs,timeLeft-retryWindow),queueSignal);
              }catch(error){
                // Record before releasing the slot, so the next ticket sees it.
                if(!signal?.aborted && !error.skipCircuit && error.name!=="UsageLimitError" &&
                   (error.name==="TimeoutError" || error.status===429 || error.status>=500))failure(identity);
                throw error;
              }
            });
            if(!result.issue && assess){
              assessing=true;
              result=await assess(result.value,current);
              assessing=false;
            }
            if(!result.issue){onAccepted?.();return result.value;}
            nextRoute=remainingAttempts>0?routeModel(task,{...ctx,previous:route,reason:result.issue}):null;
            if(result.issue==="quality")priorQualityResult={value:result.value};
            if(!nextRoute)return priorQualityResult?priorQualityResult.value:null;
            break;
          }catch(error){
            if(signal?.aborted)throw signal.reason;
            if(error instanceof ModelQueueBusy){
              if(priorQualityResult)return priorQualityResult.value;
              throw error;
            }
            if(assessing || error.name==="UsageLimitError"){
              if(priorQualityResult)return priorQualityResult.value;
              if(assessing)throw error;
            }
            if(error.name==="UsageLimitError" && error.tier===route.tier && route.escalated){
              if(!steppedBack && ["long_cv","long_posting","large_section","long_unit","non_core_language","manual_retry"].includes(route.reason)){
                const original=routeModel(task,{...ctx,skipDifficulty:true});
                if(original && original.tier!==route.tier){
                  nextRoute={...original,escalated:true};steppedBack=true;remainingAttempts++;
                  break;
                }
              }
            }
            const timeout=error.name==="TimeoutError";
            if(shortQualityRetry && timeout)return priorQualityResult.value;
            if(!timeout && ![429,500,502,503,504].includes(error.status) && !(error.status>=500))throw error;
            last=error;
            if(remainingAttempts<=0){
              if(priorQualityResult)return priorQualityResult.value;
              throw error;
            }
            const delay=Math.max(retryAfterMs(error.retryAfter,now()),error.status===429?200*2**attempt*(.5+random()):0);
            const retry=attempt===0 && (timeout || error.status===429) && !circuitOpen(identity) &&
              now()+delay<candidateDeadline;
            if(delay && (retry || hasFallback) && now()+delay<candidateDeadline){
              await sleep(Math.ceil(delay),signal);
            }
            if(!retry)break;
          }
        }
        if(nextRoute)break;
      }
      if(!nextRoute){
        if(priorQualityResult)return priorQualityResult.value;
        throw last;
      }
      route=nextRoute;
    }
  }
  return {run,circuitOpen};
}

export function conformsToSchema(value,schema){
  if(!schema)return true;
  if(schema.enum && !schema.enum.includes(value))return false;
  if(schema.type==="array")return Array.isArray(value) && value.length>=(schema.minItems ?? 0) &&
    value.length<=(schema.maxItems ?? Infinity) && value.every(item=>conformsToSchema(item,schema.items));
  if(schema.type==="object")return value!==null && typeof value==="object" && !Array.isArray(value) &&
    (schema.required || []).every(name=>Object.hasOwn(value,name)) &&
    Object.keys(value).every(name=>Object.hasOwn(schema.properties || {},name)?conformsToSchema(value[name],schema.properties[name]):schema.additionalProperties!==false);
  if(schema.type==="integer")return Number.isInteger(value);
  return !schema.type || typeof value===schema.type;
}

export function tokenCost(env,model,usage){
  const prefix="AI_PRICE_"+key(model.replace(/^(?:anthropic|openai|ollama):/,""));
  const input=setting(env[prefix+"_IN"]),output=setting(env[prefix+"_OUT"]),cached=setting(env[prefix+"_CACHED"]);
  if(!input || !output || ![Number(input),Number(output)].every(value=>Number.isFinite(value) && value>=0) ||
    usage.inputTokens==null || usage.outputTokens==null)return null;
  const cachedTokens=Math.min(usage.inputTokens,usage.cachedInputTokens || 0);
  const cachedRate=cached && Number.isFinite(Number(cached)) && Number(cached)>=0?Number(cached):Number(input);
  return ((usage.inputTokens-cachedTokens)*Number(input)+cachedTokens*cachedRate+usage.outputTokens*Number(output))/1000000;
}
