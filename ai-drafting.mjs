import {AI_TIERS,conformsToSchema,createModelRunner,ModelUnavailable,tokenCost} from "./ai-models.mjs";
import {reserveCall,throttledAlert} from "./service-ops.mjs";

const runner=createModelRunner();
const supportsNone=/^(?:gpt-6(?:\.1-(?:terra|sol)|-luna)|gpt-5\.4(?:-(?:nano|mini))?)(?:-|$)/;
const isLuna=model=>/^gpt-6-luna(?:-|$)/.test(model);
const structuredOutputLimits={resume_import:14000,translate:5000,translation:5000,interview:5000,resume_edit_evidence:3200};
const supportsLow=model=>supportsNone.test(model) || /^gpt-6\.2-(?:sol|astra)(?:-|$)/.test(model);

export function draftingProvider(env,choice){
  const [prefix,model]=/^(?:anthropic|openai|api|ollama):/.test(choice || "")?choice.split(/:(.*)/s,2):[env.DRAFT_PROVIDER || "ollama",choice];
  if(prefix==="anthropic"){
    const name=model || env.ANTHROPIC_MODEL;
    return name && env.ANTHROPIC_API_KEY?{type:prefix,url:"https://api.anthropic.com/v1/messages",token:env.ANTHROPIC_API_KEY,model:name}:null;
  }
  const openai=prefix==="openai";
  const type=openai?"api":prefix;
  if(!["api","ollama"].includes(type))return null;
  const base=type==="api"?(env.MODEL_API_BASE_URL || (openai && "https://api.openai.com/v1")):env.OLLAMA_BASE_URL;
  const token=type==="api"?(env.MODEL_API_KEY || (openai && env.OPENAI_API_KEY)):env.OLLAMA_TOKEN;
  const local=env.LOCAL_CV_PREVIEW===true && type==="ollama" && base==="http://127.0.0.1:11434";
  if(!base || (!token && !local))return null;
  try{
    const url=new URL(base);
    if((!local && url.protocol!=="https:") || url.username || url.password || url.search || url.hash)return null;
    url.pathname=type==="api"?url.pathname.replace(/\/$/,"")+"/chat/completions":"/api/chat";
    return {type,openai,url:url.href,token,model};
  }catch{return null;}
}

function providerChoice(env,choice){
  if(choice==="anthropic")return draftingProvider(env,"anthropic:");
  return draftingProvider(env,choice);
}

export function defaultDraftModel(env){
  return (env.DRAFT_PROVIDER || "ollama")==="ollama"?env.OLLAMA_MODEL || "qwen3:1.7b":env.MODEL_API_MODEL;
}

function payloadFor(provider,route,name,schema,messages,budget,jsonMode=false){
  const {model,type,openai}=provider;
  const ceiling=structuredOutputLimits[route.task] ?? route.maxTokens;
  const maxTokens=openai && isLuna(model)?Math.min(budget ?? route.maxTokens,ceiling):budget ?? route.maxTokens;
  if(type==="anthropic")return {model,max_tokens:maxTokens,system:messages[0].content,messages:messages.slice(1),
    tools:[{name,description:"Return the requested structured result.",input_schema:schema}],tool_choice:{type:"tool",name}};
  const settings=type==="api"?
    {response_format:jsonMode?{type:"json_object"}:{type:"json_schema",json_schema:{name,strict:true,schema}},[openai?"max_completion_tokens":"max_tokens"]:maxTokens}:
    {think:false,format:schema,options:{temperature:0,num_predict:maxTokens,...(route.task==="interview" && {num_ctx:16384})}};
  const effort=isLuna(model)?"none":route.tier==="PREMIUM" && route.task!=="cover_letter"?(supportsLow(model)?"low":null):(supportsNone.test(model)?"none":null);
  const reasoning=openai && effort?{reasoning_effort:effort}:{};
  const temperature=openai && (effort==="none" || /^(?:gpt-4|gpt-3\.5)/.test(model))?{temperature:0}:{};
  return {model,...settings,messages,stream:false,...(openai?{store:false,...reasoning,...temperature}:{})};
}

async function rejectedStructuredOutput(response){
  if(![400,422].includes(response.status))return false;
  const {error}=await response.json().catch(()=>({}));
  return error?.param==="response_format" || /json_schema|structured outputs|response_format/i.test(error?.message || "");
}

function unpack(provider,response){
  if(provider.type==="anthropic")return response.content?.find(block=>block.type==="tool_use")?.input;
  const content=provider.type==="api"?response.choices?.[0]?.message?.content:response.message?.content;
  return JSON.parse(content);
}

export async function completeDraft(env,{task,name=task,schema,messages,budget,context={},deadline,signal,buildId,quality,assess,onSuccess,attemptLimit,preferFallback}){
  const defaultModel=defaultDraftModel(env);
  return runner.run(task,{env,defaultModel,...context},{
    signal,deadline:deadline ?? Date.now()+75000,attemptLimit,preferFallback,assess,
    modelKey:model=>{
      const provider=providerChoice(env,model);
      return provider?.model?provider.url+"#"+provider.model:model;
    },
    onEscalate:route=>console.log(JSON.stringify({event:"ai_model_escalation",buildId,task:route.task,tier:route.tier,model:route.model,reason:route.reason})),
    request:async(route,timeoutMs,queueSignal)=>{
      if(timeoutMs<=0)throw new DOMException("Drafting deadline reached","TimeoutError");
      const provider=providerChoice(env,route.model);
      if(!provider?.model){const error=new ModelUnavailable("The model provider is not configured.");error.skipCircuit=true;throw error;}
      const timeout=AbortSignal.timeout(Math.ceil(timeoutMs));
      const headers={"Content-Type":"application/json",...(provider.type==="anthropic"?
        {"x-api-key":provider.token,"anthropic-version":"2023-06-01"}:provider.token?{Authorization:"Bearer "+provider.token}:{})};
      const send=async(jsonMode)=>{
        await reserveCall(env,"ai",route.tier);
        const started=Date.now();
        let raw,value,status="ok";
        try{
          const response=await fetch(provider.url,{method:"POST",redirect:"error",headers,
            signal:AbortSignal.any([timeout,...(queueSignal?[queueSignal]:[])]),
            body:JSON.stringify(payloadFor(provider,route,name,schema,jsonMode?[...messages,{role:"user",content:"Return only a JSON object conforming to this schema: "+JSON.stringify(schema)}]:messages,budget,jsonMode))});
          if(!jsonMode && provider.openai && isLuna(provider.model) && await rejectedStructuredOutput(response)){
            status="schema_format_rejected";
            return {retryJson:true};
          }
          if(!response.ok)throw new ModelUnavailable("Drafting provider returned HTTP "+response.status,response.status,response.headers.get("Retry-After"));
          try{raw=await response.json();value=unpack(provider,raw);}
          catch(error){if(timeout.aborted || queueSignal?.aborted)throw error;}
          if(!conformsToSchema(value,schema)){
            status="schema";
            return {issue:jsonMode?"quality":"schema_validation"};
          }
          if(quality && !quality(value)){status="quality";return {value,issue:"quality"};}
          onSuccess?.({...route,model:provider.model});
          return {value};
        }catch(error){
          if(timeout.aborted || queueSignal?.reason?.name==="TimeoutError"){
            status="timeout";throw new DOMException("Drafting model timed out","TimeoutError");
          }
          status=error.status?"http_"+error.status:"failed";
          if(error instanceof TypeError && !queueSignal?.aborted)throw new ModelUnavailable("Could not reach the drafting model.");
          throw error;
        }finally{
          if(env.OPS_MONITORING==="1"){
            const usage=raw?.usage || {};
            const settings={inputTokens:usage.prompt_tokens ?? (usage.input_tokens==null?undefined:usage.input_tokens+
              (usage.cache_read_input_tokens || 0)+(usage.cache_creation_input_tokens || 0)) ?? raw?.prompt_eval_count ?? null,
              outputTokens:usage.completion_tokens ?? usage.output_tokens ?? raw?.eval_count ?? null,
              cachedInputTokens:usage.prompt_tokens_details?.cached_tokens ?? usage.cache_read_input_tokens ?? null};
            const row={buildId,stage:name,task:route.task,tier:route.tier,model:provider.model,
              escalated:route.escalated,fallbackUsed:route.fallbackUsed,elapsedMs:Date.now()-started,status,...settings,
              ...(Array.isArray(value?.edits) && {proposedIds:value.edits.map(edit=>edit?.id).filter(Number.isInteger)}),
              estimatedCostUsd:tokenCost(env,provider.model,settings)};
            await recordAttempt(env,row);
          }
        }
      };
      const result=await send(false);
      return result.retryJson?send(true):result;
    }
  });
}

async function recordAttempt(env,row){
  console.log(JSON.stringify({event:"resume_edit_tokens",...row}));
  if(!env.DB)return;
  try{
    await env.DB.prepare("INSERT INTO ai_model_attempts(at,build_id,tier,model,escalated,fallback,elapsed_ms,failed,input_tokens,output_tokens,cached_tokens,cost_usd,task) VALUES(unixepoch(),?,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(row.buildId || null,row.tier,row.model,Number(row.escalated),Number(row.fallbackUsed),row.elapsedMs,
        Number(row.status!=="ok" && row.status!=="quality"),row.inputTokens,row.outputTokens,row.cachedInputTokens,row.estimatedCostUsd,row.task).run();
  }catch{console.error("Could not store model attempt telemetry");}
}

export async function buildModelStats(env,buildId){
  if(!env.DB)return {};
  try{
    const {results}=await env.DB.prepare("SELECT tier,model,count(*) AS calls,max(escalated) AS escalated,max(fallback) AS fallbackUsed, "+
      "sum(input_tokens) AS inputTokens,sum(output_tokens) AS outputTokens,sum(cached_tokens) AS cachedInputTokens, "+
      "sum(cost_usd) AS estimatedCostUsd,count(cost_usd) AS pricedCalls FROM ai_model_attempts WHERE build_id=? GROUP BY tier,model").bind(buildId).all();
    const sum=field=>results.reduce((total,row)=>total+(row[field] || 0),0);
    return {models:results,tier:[...new Set(results.map(row=>row.tier))],model:[...new Set(results.map(row=>row.model))],
      escalated:results.some(row=>row.escalated),fallbackUsed:results.some(row=>row.fallbackUsed),
      inputTokens:sum("inputTokens"),outputTokens:sum("outputTokens"),cachedInputTokens:sum("cachedInputTokens"),
      estimatedCostUsd:sum("pricedCalls")?sum("estimatedCostUsd"):null,pricedCalls:sum("pricedCalls")};
  }catch{console.error("Could not read build model telemetry");return {};}
}

export async function checkModelHealth(env){
  if(env.OPS_MONITORING!=="1" || !env.DB)return;
  const {results}=await env.DB.prepare(
    "WITH series AS (SELECT tier,elapsed_ms,ROW_NUMBER() OVER(PARTITION BY tier ORDER BY elapsed_ms) AS rank,"+
    "COUNT(*) OVER(PARTITION BY tier) AS total,AVG(failed) OVER(PARTITION BY tier) AS error_rate "+
    "FROM ai_model_attempts WHERE at>=unixepoch()-900) "+
    "SELECT tier,total,error_rate,elapsed_ms AS p95_ms FROM series WHERE rank=(95*total+99)/100").bind().all();
  for(const row of results){
    if(!AI_TIERS.includes(row.tier))continue;
    const tier=row.tier.toLowerCase();
    if(row.error_rate>.02)await throttledAlert(env,"ai_tier_"+tier+"_error_rate");
    if(row.p95_ms>(row.tier==="PREMIUM"?25000:15000))await throttledAlert(env,"ai_tier_"+tier+"_latency");
  }
  await env.DB.prepare("DELETE FROM ai_model_attempts WHERE at<unixepoch()-604800").bind().run();
}
