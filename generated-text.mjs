export const proseInstruction = "Write generated prose without em dashes. Use a comma, parentheses or a new sentence, in the requested language. Keep verbatim evidence fields and link destinations exact.";

// A learning goal is not evidence that a tool was used. Keep names like
// "machine learning" and "Learning Management System" valid.
export function atsLearningGoal(text){
  return /\b(?:(?:willing|keen|eager|ready|open|looking|want|hope|plan|would like) to (?:learn|explore|gain experience|develop skills|work with)|(?:interested in|interest in|areas of interest|aspiring to|currently learning|planning to learn|open to learning|looking forward to learning|willingness to learn)|(?:bereit|motiviert|bestrebt),? .{0,55}zu (?:er)?lernen|interesse an|möchte .{0,55}lernen|souhaite apprendre|désireux d['’]apprendre|ganas de aprender|dispuesto a aprender|wil .{0,55}leren)\b/iu.test(text);
}

// Apply only to authored text. Source excerpts, document IDs and links are data.
export function generatedText(text) {
  if (typeof text !== "string" || !/\u2014|&(?:mdash|#8212|#x2014);/i.test(text)) return text;
  const tokens=/((?:https?:\/\/|mailto:|www\.|(?:linkedin|github)\.com\/)[^\s<>"\]]+|[^\s<>(),;:]+@[^\s<>(),;:]+\.[^\s<>(),;:]+)|[ \t]*(?:\u2014|&(?:mdash|#8212|#x2014);)+[ \t]*/giu;
  return text.replace(tokens,(match,link,index)=>{
    if(link)return link;
    const before=text[index-1], after=text[index+match.length];
    if(!before || !after || /[\r\n]/.test(before) || /[\r\n.!?,:;)\]]/.test(after))return "";
    if(/\d/.test(before) && /\d/.test(after))return "-";
    return /[,.:;!?]/.test(before)?" ":", ";
  });
}

// Only touch the generated copy's printable fields. Keep sourceCv, posting text,
// links, portrait data, IDs and the original document available for verification.
export function cleanResumeProse(doc) {
  const printable=text=>generatedText(text).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u00ad\u200b\ufeff\ufffd\p{Co}]/gu,"")
    .replace(/\*\*([^*\n]+)\*\*/g,"$1").replace(/^\s*(?:[:;,|•·]\s*){2,}(?=\p{L})/gmu,"")
    .replace(/^[\t ]*[\p{Extended_Pictographic}\uFE0F]+[\t ]+(?=\p{L})/gmu,"")
    .replace(/^[\t ]*[:;,|•·*]+[\t ]*$/gm,"");
  const clean=(object,keys)=>{
    for (const key of keys) if (typeof object?.[key]==="string") object[key]=printable(object[key]);
  };
  clean(doc,["summary"]);
  clean(doc.personal,["name","headline","location"]);
  for(const section of doc.sections){
    clean(section,["title","text"]);
    for(const entry of section.items||[])clean(entry,["title","company","location","start","end","bullets","school","degree",
      "details","kind","role","name","link","description","issuer","date","level"]);
  }
  return doc;
}
