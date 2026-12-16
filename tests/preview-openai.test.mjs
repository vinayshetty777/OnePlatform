import test from "node:test";
import assert from "node:assert/strict";
import {configurePreviewOpenAI} from "../preview-openai.mjs";

const args=["--cv","--shared-openai"];
test("linked preview only reads a shared key on explicit opt-in, with no local override",()=>{
  let reads=0;
  const read=()=>{reads++;return {MODEL_API_KEY:"fixture",RESEND_API_KEY:"unrelated"};};
  for(const flags of [[],["--cv"],["--shared-openai"]])configurePreviewOpenAI({},flags,read);
  for(const env of [{OPENAI_API_KEY:"local"},{MODEL_API_KEY:"local"},{DRAFT_PROVIDER:"api"},
    {MODEL_API_BASE_URL:"https://other.invalid"}])configurePreviewOpenAI(env,args,read);
  assert.equal(reads,0);
  const env={};
  configurePreviewOpenAI(env,args,read);
  assert.equal(reads,1);
  assert.deepEqual(env,{OPENAI_API_KEY:"fixture"});
});

test("shared preview ignores missing credentials and custom provider settings",()=>{
  for(const primary of [{},{MODEL_API_KEY:"fixture",DRAFT_PROVIDER:"ollama"},
    {MODEL_API_KEY:"fixture",MODEL_API_BASE_URL:"https://other.invalid"}]){
    const env={};
    configurePreviewOpenAI(env,args,()=>primary);
    assert.deepEqual(env,{});
  }
});
