// Only built by prepare-scale-stage. No public application routes, provider keys or production bindings.
import app from "../dist/server/index.js";
import {pilotLimits} from "../dist/server/capacity.mjs";
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),n=>n.toString(16).padStart(2,"0")).join("");
const modelTransport=async(_,options)=>{
  const marker=JSON.parse(JSON.parse(options.body).messages[1].content).profile;
  await new Promise(resolve=>setTimeout(resolve,750));
  return Response.json({usage:{prompt_tokens:160,completion_tokens:20},choices:[{message:{content:JSON.stringify({summary:marker})}}]});
};
function fixture(env){
  return {...pilotLimits,DB:env.DB,DRAFT_QUEUE:env.DRAFT_QUEUE,STRIPE_MODE:"test",OPS_MONITORING:"1",modelTransport,
    MODEL_API_BASE_URL:"https://invalid.invalid",MODEL_API_MODEL:"fixture",MODEL_API_KEY:"fixture",DRAFT_PROVIDER:"api",
    AI_PRICE_FIXTURE_IN:"1",AI_PRICE_FIXTURE_OUT:"2",AI_DAILY_CALL_LIMIT:"120000",AI_DAILY_LIMIT_STANDARD:"80000",
    AI_USER_DAILY_CALL_LIMIT:"120"};
}
export default {
  async queue(batch,env){return app.queue(batch,fixture(env));},
  async fetch(req,env,ctx){
    const secret=req.headers.get("X-Test");
    if(req.method!=="POST"||!secret||Date.now()>Number(env.END_AT)||await hash(secret)!==env.TEST_HASH)return new Response(null,{status:404});
    const {index,route,id}=await req.json();
    if(!Number.isInteger(index)||index<0||index>=15000)return new Response(null,{status:400});
    const user="stage-"+index;
    const origin=new URL(req.url).origin;
    const headers={"Content-Type":"application/json",Origin:origin,Prefer:"respond-async","X-Workspace-Account":await hash(user),
      cookie:"__Host-role-desk-session="+await hash(secret+"-"+index)};
    const request=(path,body)=>app.fetch(new Request(origin+path,{headers,method:body?"POST":"GET",body:body?JSON.stringify(body):undefined}),fixture(env),ctx);
    if(route==="account")return request("/api/account");
    if(route==="project")return request("/api/resume-projects?name=Resume");
    if(route==="draft")return request("/api/draft",{kind:"summary",job:"Reporting analyst",language:"en",profile:"Reporting analyst with SQL experience at "+user+"."});
    if(route==="poll")return request("/api/draft?status=1",{kind:"queue_status",id});
    return new Response(null,{status:400});
  }
};
