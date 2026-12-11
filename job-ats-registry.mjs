// ATS discovery records a public tenant identifier. A separate verified record
// is required to fetch the board, since a job link does not grant feed rights.
export function atsTenant(value){
  let url;
  try{url=new URL(value);}catch{return null;}
  if(url.protocol!=="https:" || url.port || url.username || url.password)return null;
  const host=url.hostname;
  const parts=url.pathname.split("/").filter(Boolean);
  const scopes=/^(boards|job-boards)(?:\.eu)?\.greenhouse\.io$/.test(host)?["greenhouse",parts[0]]:
    /^(jobs|jobs\.eu)\.lever\.co$/.test(host)?["lever",parts[0]]:
    host==="jobs.ashbyhq.com"?["ashby",parts[0]]:
    host==="jobs.smartrecruiters.com"?["smartrecruiters",parts[0]]:
    host==="apply.workable.com"?["workable",parts[0]]:
    host==="join.com" && parts[0]==="companies"?["join",parts[1]]:
    (/^([a-z0-9-]+)\.(jobs\.personio\.(?:de|com)|recruitee\.com|teamtailor\.com|bamboohr\.com)$/i.exec(host)?.slice(1) || []).reverse();
  if(scopes.length!==2)return null;
  const ats=({recruiteecom:"recruitee",teamtailorcom:"teamtailor",bamboohrcom:"bamboohr",jobspersoniode:"personio",jobspersoniocom:"personio"})[scopes[0].replaceAll(".","")] || scopes[0];
  const tenant=scopes[1];
  if(!/^[a-z0-9][a-z0-9_-]{0,80}$/i.test(tenant || ""))return null;
  return {ats,tenant};
}

export async function discoverBoards(env,market,jobs){
  if(!env.DB)return;
  const seen=new Map();
  for(const job of jobs){
    if(job.attributionRequired || ["Careerjet","Talent.com","Jooble","Adzuna"].includes(job.source))continue;
    for(const url of [job.url,...(job.identityUrls || [])]){
      const board=atsTenant(url);
      if(board)seen.set(board.ats+"/"+board.tenant,board);
    }
    if(seen.size>=100)break;
  }
  if(!seen.size)return;
  const rows=[...seen.values()].slice(0,100).map(board=>[board.ats,board.tenant,market]);
  await env.DB.prepare("INSERT INTO job_ats_boards(ats,tenant,market,observed_at) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),unixepoch() FROM json_each(?) WHERE 1 ON CONFLICT(ats,tenant,market) DO UPDATE SET observed_at=excluded.observed_at").bind(JSON.stringify(rows)).run();
}

export async function boardRows(env,market,seeds){
  if(!env.DB)return seeds;
  const limit=Math.max(1,Math.min(50,Number(env.ATS_BOARDS_PER_SEARCH)||24));
  try{
    if(seeds.length){
      await env.DB.prepare("INSERT OR IGNORE INTO job_ats_boards(ats,tenant,market,status,observed_at) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),?,'seed',unixepoch() FROM json_each(?)").bind(market,JSON.stringify(seeds.map(({ats,tenant})=>[ats,tenant]))).run();
    }
    const {results}=await env.DB.prepare("SELECT ats,tenant,label,status,refreshed_at,jobs_json FROM job_ats_boards WHERE market=? AND status IN ('approved','seed') ORDER BY status,observed_at DESC,tenant LIMIT ?").bind(market,limit).all();
    return results;
  }catch{return seeds.slice(0,limit);}
}
