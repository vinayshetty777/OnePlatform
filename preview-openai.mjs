import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {basename,dirname,join,resolve} from "node:path";
import {parseEnv} from "node:util";

function primaryEnv(){
  const cwd=import.meta.dirname;
  const gitDir=execFileSync("git",["rev-parse","--path-format=absolute","--git-common-dir"],
    {cwd,encoding:"utf8",stdio:["ignore","pipe","ignore"],windowsHide:true}).trim();
  if(basename(gitDir)!==".git" || resolve(dirname(gitDir))===resolve(cwd))return {};
  return parseEnv(readFileSync(join(dirname(gitDir),".env.local"),"utf8"));
}

const official=env=>(env.DRAFT_PROVIDER || "openai")==="openai" &&
  (!env.MODEL_API_BASE_URL || /^https:\/\/api\.openai\.com\/v1\/?$/.test(env.MODEL_API_BASE_URL));

// Only for an explicitly opted-in local preview. Never import unrelated settings
// (mail, payments, job feeds), change process.env or forward a key to another API.
export function configurePreviewOpenAI(env,args,readPrimary=primaryEnv){
  if(!args.includes("--cv") || !args.includes("--shared-openai") ||
     env.MODEL_API_KEY || env.OPENAI_API_KEY || !official(env))return;
  try{
    const primary=readPrimary();
    const key=primary.OPENAI_API_KEY || primary.MODEL_API_KEY;
    if(key && official(primary))env.OPENAI_API_KEY=key;
  }catch{
    console.warn("Could not read the primary checkout's local OpenAI settings.");
  }
}
