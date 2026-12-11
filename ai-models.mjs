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
  section:"STANDARD", section_edits:"STANDARD", ats_review:"STANDARD",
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
  task=aliases[task] || task;
  const known=Object.hasOwn(taskTiers,task);
  let base=known?taskTiers[task]:"STANDARD";
  if(task==="cover_letter" && ctx.automaticCover)base="STANDARD";
  if(task==="ats_review" && ctx.units?.length>8)base="PREMIUM";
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
  async function queued(tier,cap,signal,operation){
    const slot=slots.get(tier) || {active:0,queue:[]};
    slots.set(tier,slot);
    if(signal?.aborted)throw signal.reason;
    if(slot.active<cap && !slot.queue.length)slot.active++;
    else await new Promise((resolve,reject)=>{
      const ticket={cap,grant(){
        signal?.removeEventListener("abort",cancel);slot.active++;resolve();
      }};
      function cancel(){
        const index=slot.queue.indexOf(ticket);
        if(index!==-1)slot.queue.splice(index,1);
        reject(signal.reason);
      }
      signal?.addEventListener("abort",cancel,{once:true});
      slot.queue.push(ticket);
    });
    try{return await operation();}
    finally{
      slot.active--;
      while(slot.queue.length && slot.active<slot.queue[0].cap)slot.queue.shift().grant();
      if(!slot.active && !slot.queue.length)slots.delete(tier);
    }
  }
  async function run(task,ctx,{request,signal,deadline=Infinity,onEscalate=()=>{},modelKey=model=>model,attemptLimit=Infinity,preferFallback=false,assess}){
    let route=routeModel(task,ctx);
    if(!route)throw new ModelUnavailable("AI task is disabled or has no model.");
    let remainingAttempts=attemptLimit;
    let priorQualityResult;
    let steppedBack=false;
    while(route){
      if(route.reason)onEscalate(route);
      const {env={}}=ctx;
      const configured=Number(env["AI_CONCURRENCY_"+route.tier]);
      const cap=Number.isSafeInteger(configured) && configured>0?configured:8;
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
        const fallbackWindow=hasFallback?Math.min(6500,(deadline-now())/3):0;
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
            const queueSignal=Number.isFinite(remaining)?AbortSignal.any([...(signal?[signal]:[]),AbortSignal.timeout(Math.ceil(remaining))]):signal;
            let result=await queued(current.tier,cap,queueSignal,()=>{
              const timeLeft=candidateDeadline-now();
              const retryWindow=hasFallback && attempt===0 && timeLeft<current.timeoutMs+2500?Math.min(2500,timeLeft/3):0;
              return request(current,Math.min(current.timeoutMs,timeLeft-retryWindow),queueSignal);
            });
            if(!result.issue && assess){
              assessing=true;
              result=await assess(result.value,current);
              assessing=false;
            }
            if(!result.issue)return result.value;
            nextRoute=remainingAttempts>0?routeModel(task,{...ctx,previous:route,reason:result.issue}):null;
            if(result.issue==="quality")priorQualityResult={value:result.value};
            if(!nextRoute)return priorQualityResult?priorQualityResult.value:null;
            break;
          }catch(error){
            if(signal?.aborted)throw signal.reason;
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
            if(!timeout && ![429,500,502,503,504].includes(error.status) && !(error.status>=500))throw error;
            last=error;
            if(!error.skipCircuit)failure(identity);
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
