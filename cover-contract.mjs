export const paragraphsSchema = {
  type:"array", items:{type:"object",additionalProperties:false,
    properties:{text:{type:"string"},resumeQuote:{type:"string"},jobQuote:{type:"string"}},
    required:["text","resumeQuote","jobQuote"]}
};
const clean=s=>s.replace(/\s+/g," ").trim();
export function checkedLetter(doc, resume, job){
  const blocks=doc?.paragraphs;
  if(!Array.isArray(blocks) || blocks.length<3 || blocks.length>12)return null;
  let hasPair=false;
  const seen=new Set(), body=[];
  for(const block of blocks){
    if(!block || !["text","resumeQuote","jobQuote"].every(k=>typeof block[k]==="string"))return null;
    const text=clean(block.text), r=clean(block.resumeQuote), j=clean(block.jobQuote);
    if(text.length<12 || text.length>2000 || seen.has(text.toLowerCase()))return null;
    if(r && (r.length<8 || !clean(resume).includes(r)))return null;
    if(j && (j.length<8 || !clean(job).includes(j)))return null;
    const numbers=s=>s.match(/\d+(?:[.,]\d+)*/g) || [];
    const cited=new Set(numbers(r+" "+j));
    if(numbers(text).some(n=>!cited.has(n)))return null;
    if(r && j)hasPair=true;
    seen.add(text.toLowerCase());body.push(text);
  }
  return hasPair?body.join("\n\n"):null;
}
const checks=["usableResume","usablePosting","candidateClaimsSupported","roleAndEmployerCorrect","answersJobRequirements","naturalCandidateVoice"];
export const reviewSchema={type:"object",additionalProperties:false,required:checks,
  properties:Object.fromEntries(checks.map(k=>[k,{type:"boolean"}]))};
export const passedReview=review=>checks.every(key=>review?.[key]===true);
