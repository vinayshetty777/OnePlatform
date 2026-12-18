// Shared, coarse labels only. No raw campaign values or referring URLs in account data.
export const sources=Object.freeze({
  search:"Search engine (unpaid result)", ai_search:"AI assistant", directory:"Unpaid directory",
  linkedin:"LinkedIn (unpaid post or profile)", reddit:"Reddit (unpaid post)",
  student_community:"University or student community", referral:"Friend or colleague",
  instagram_organic:"Instagram (unpaid post or profile)", instagram_paid:"Instagram ad",
  instagram_unspecified:"Instagram (unsure which)", paid:"Other paid ad", other:"Other"
});

export function sourceName(value){
  return typeof value==="string" && Object.hasOwn(sources,value)?value:"unknown";
}

const inviteCode=q=>/^[a-z0-9]{10}$/i.test(q.get("ref")||"")?q.get("ref").toUpperCase():"";
const organicMedia={
  instagram_organic:["organic","organic_social","bio"],
  linkedin:["organic","organic_social"], reddit:["organic","organic_social"],
  student_community:["organic","community"], referral:["organic","referral"],
  search:["organic","organic_search"], ai_search:["organic","referral","organic_search"],
  directory:["organic","referral","directory"]
};
export function suggestedSource(url){
  const q=url.searchParams;
  const source=(q.get("utm_source")||"").toLowerCase();
  const instagram=["ig","instagram"].includes(source);
  const media=q.getAll("utm_medium").map(v=>v.trim().toLowerCase().replace(/[- ]/g,"_"));
  // Facebook's link identifier alone also occurs on unpaid links.
  if(["gclid","gbraid","wbraid","msclkid","dclid"].some(key=>q.has(key)))return "paid";
  if(media.some(v=>/(^|_)(paid|paidsocial|paidsearch|ads?|advertising|cpc|ppc|cpm|sponsored|display|retargeting)(_|$)/.test(v)))
    return instagram?"instagram_paid":"paid";
  if(q.getAll("utm_source").length>1 || media.length>1)return "unknown";
  if(!q.has("utm_source") && !media.length){
    if(q.has("via"))return sourceName(q.get("via"));
    return inviteCode(q)?"referral":"unknown";
  }
  const channel=instagram?"instagram_organic":source;
  if(Object.hasOwn(organicMedia,channel) && organicMedia[channel].includes(media[0]))return channel;
  return instagram?"instagram_unspecified":"unknown";
}

// Keep the trusted destination and its existing next parameter, including /profile#referrals.
export function signupQuery(url){
  const channel=suggestedSource(url),ref=inviteCode(url.searchParams);
  const tags=new URLSearchParams();
  if(channel!=="unknown" || ref)tags.set("via",channel);
  if(ref)tags.set("ref",ref);
  return tags.toString();
}

export function tagSignupLinks(html,url){
  const tags=signupQuery(url).replaceAll("&","&amp;");
  if(!tags)return html;
  return html.replace(/(<a\s[^>]*?\bhref=")(\/(?:login|register|profile|ats-checker|tools\/ats-checker))(\?[^"#]*)?(?=["#])/gi,
    (_,before,path,query)=>before+path+(query?query+"&amp;":"?")+tags);
}

export function sourceField(req,fields){
  const selected=req.method==="GET"?suggestedSource(new URL(req.url)):sourceName(fields.get("signup_channel"));
  return '<label for="signup-channel">How did you find us? (optional)</label>'+
    '<select name="signup_channel" id="signup-channel" aria-describedby="signup-note">'+
    '<option value="">Prefer not to say</option>'+
    Object.entries(sources).map(([v,name])=>'<option value="'+v+'"'+(selected===v?' selected':'')+'>'+name+'</option>').join("")+
    '</select><p class="detail" id="signup-note">Your link may suggest an answer. Change it or skip it. We count signups and first signed-in ATS checks by source. If you skip, we record the source as unknown.</p>';
}

// D1 and local SQLite report changed rows differently. Only a new, verified
// account may acquire a label. A later sign-in cannot reattribute it.
export async function recordSignup(env,userId,key,meta,insert){
  if(!(insert?.meta?.changes ?? insert?.changes) || !Object.hasOwn(meta,"signup_channel"))return;
  try{
    await env.DB.prepare("INSERT OR IGNORE INTO signup_channels(user_id,account_key,channel) VALUES(?,?,?)")
      .bind(userId,key,sourceName(meta.signup_channel)).run();
  }catch{console.warn("Signup channel unavailable");}
}

export async function firstCheck(env,key){
  try{
    await env.DB.prepare("UPDATE signup_channels SET first_check=unixepoch() WHERE account_key=? AND first_check IS NULL")
      .bind(key).run();
  }catch{console.warn("First ATS check measurement unavailable");}
}
