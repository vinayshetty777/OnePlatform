import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {checkReadiness,required} from "../scripts/release-readiness.mjs";
import {pilotLimits} from "../capacity.mjs";
const config=name=>JSON.parse(readFileSync(new URL("../wrangler."+name+".jsonc",import.meta.url),"utf8").replace(/^\s*\/\/.*$/gm,""));
test("staging must pin the EU database jurisdiction and explicitly use test payments",()=>{
  const stage=config("testing"),prod=config("production");
  delete stage.d1_databases.find(b=>b.binding==="DB").jurisdiction;
  delete stage.vars.STRIPE_MODE;
  const gaps=checkReadiness(prod,stage);
  assert.ok(gaps.includes("staging D1 EU jurisdiction"));
  assert.ok(gaps.includes("staging payment mode"));
});
test("weekly pass migrations preserve previous orders and invoices, including old writer defaults",t=>{
  for(const [folder,version,table,columns] of [
    ["drizzle","0036","prepaid_orders","id,account_key,market,months,amount,currency,created"],
    ["finance-migrations","0003","billing_evidence","order_id,market,months,currency,gross,paid_at,invoice_expected,retain_until"]
  ]){
    const root=new URL("../"+folder+"/",import.meta.url);
    const db=new DatabaseSync(":memory:");
    t.after(()=>db.close());
    const files=readdirSync(root).filter(n=>n.endsWith(".sql")).sort();
    const run=file=>db.exec(readFileSync(new URL(file,root),"utf8"));
    files.filter(name=>name.slice(0,4)<version).forEach(run);
    const insert=(id,months,days)=>{
      const values=table==="prepaid_orders"?[id,"member","DE",months,1799,"eur",100]:[id,"DE",months,"eur",1799,100,1,2000000000];
      if(days!==undefined)values.push(days);
      db.prepare("INSERT INTO "+table+"("+columns+(days===undefined?"":",days")+") VALUES ("+values.map(()=>"?").join(",")+")").run(...values);
    };
    insert("previous",1);
    files.filter(name=>name.startsWith(version+"_")).forEach(run);
    insert("old-writer",3);
    insert("weekly",0,7);
    assert.throws(()=>insert("invalid",3,7),/CHECK constraint/);
    assert.deepEqual(db.prepare("SELECT months,days FROM "+table+" ORDER BY months").all().map(row=>[row.months,row.days]),[[0,7],[1,0],[3,0]]);
  }
});
test("both Worker runtimes accept protected outbound AI, mail and job requests",()=>{
  const prod=config("production"),stage=config("testing");
  const gaps=()=>checkReadiness(prod,stage).filter(item=>!required.includes(item));
  assert.deepEqual(gaps(),[]);
  delete stage.compatibility_flags;
  assert.deepEqual(gaps(),["staging outbound redirect protection"]);
  prod.compatibility_flags=[];
  assert.deepEqual(gaps(),["production outbound redirect protection","staging outbound redirect protection"]);
});
test("release queues have isolated matching producers, consumers and recovery before draft expiry",()=>{
  const prod=config("production"),stage=config("testing");
  const check=()=>checkReadiness(prod,stage).filter(item=>!required.includes(item));
  assert.deepEqual(check(),[]);
  stage.queues.consumers=[];
  assert.deepEqual(check(),["staging draft queue binding"]);
  stage.queues=structuredClone(prod.queues);
  assert.deepEqual(check(),["isolated staging draft queue"]);
  prod.triggers.crons=["*/15 * * * *"];
  assert.ok(check().includes("production scheduled maintenance"));
  delete prod.queues;
  assert.ok(check().includes("production draft queue binding"));
});
test("pilot limits and monitoring are consistent across release targets and secrets stay out of vars",()=>{
  for(const name of ["production","testing"]){
    const v=config(name).vars;
    for(const [key,value] of Object.entries({...pilotLimits,OPS_MONITORING:"1",THEIRSTACK_PRIMARY:"1",THEIRSTACK_ENABLED:"1",
      GOOGLE_JOBS_PROVIDER:"jsearch",FANTASTIC_JOBS_ENABLED:"1",PAID_SOURCES_ALWAYS:"0",PAID_MIN_FREE_RESULTS:"40"})){
      assert.equal(v[key],value,name+" "+key);
    }
    for(const key of ["THEIRSTACK_API_KEY","JSEARCH_API_KEY","FANTASTIC_JOBS_API_KEY"])assert.ok(!(key in v));
  }
});
test("both release configs support the paced nine-call workload with finite account and tier ceilings",()=>{
  for(const name of ["production","testing"]){
    const v=config(name).vars;
    assert.deepEqual([v.AI_DAILY_CALL_LIMIT,v.AI_USER_DAILY_CALL_LIMIT,v.AI_DAILY_LIMIT_FAST,v.AI_DAILY_LIMIT_STANDARD,v.AI_DAILY_LIMIT_PREMIUM].map(Number),[120000,120,80000,80000,40000]);
  }
});
test("release checks reject stale or absent evidence, live payment mode and production database reuse in staging",()=>{
  const prod=config("production"),stage=config("testing"),today="2026-12-13";
  assert.deepEqual(checkReadiness(prod,stage,{},today),required);
  const records=Object.fromEntries(required.map(key=>[key,{ref:"TEST-1",reviewed:"2026-12-01",expires:"2027-01-01"}]));
  assert.deepEqual(checkReadiness(prod,stage,records,today),[]);
  records["eea"].expires=today;
  records["uk"].reviewed="2026-12-14";
  records["us-states"].reviewed="2026-02-31";
  stage.d1_databases[0].database_id=prod.d1_databases[0].database_id;
  stage.vars.STRIPE_MODE="live";
  assert.deepEqual(checkReadiness(prod,stage,records,today),["isolated staging bindings","staging payment mode","eea","uk","us-states"]);
});
