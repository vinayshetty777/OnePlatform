// Only these credential providers use the server-side reader. Other public links
// are read by the user's browser when the issuing site permits cross-origin reads.
const issuers=["credly.com","credential.net","accredible.com","learn.microsoft.com","coursera.org","badgr.com","openbadgefactory.com"];
export function certificateUrl(value,base) {
  const url=new URL(value,base), host=url.hostname;
  if(url.protocol!=="https:" || url.username || url.password || url.port || !host.includes(".") ||
    /^[\d.]+$/.test(host) || host.includes(":") || /\.(?:local|localhost|lan|internal|home|arpa)\.?$/i.test(host))throw Error("Enter a public HTTPS credential or image link.");
  return url;
}
export const supportedIssuer=url=>issuers.some(host=>url.hostname===host || url.hostname.endsWith("."+host));

async function boundedBody(response,limit) {
  if(Number(response.headers.get("content-length"))>limit){await response.body?.cancel();throw Error("The issuer file is too large.");}
  const reader=response.body.getReader(), chunks=[];
  let length=0;
  try{
    for(;;){
      const {done,value}=await reader.read();if(done)break;
      length+=value.byteLength;
      if(length>limit){await reader.cancel();throw Error("The issuer file is too large.");}
      chunks.push(value);
    }
  }finally{reader.releaseLock();}
  return new Blob(chunks,{type:response.headers.get("content-type").split(";")[0]});
}

export async function readCertificateImage(value,{issuerOnly=false,request=fetch}={}) {
  let url=certificateUrl(value), readPage=false;
  for(let hop=0;hop<5;hop++){
    if(issuerOnly && !supportedIssuer(url))throw Error("Use a direct public image link or upload the certificate image.");
    const response=await request(url.href,{redirect:"manual",credentials:"omit",referrerPolicy:"no-referrer",
      signal:AbortSignal.timeout(10000),headers:{Accept:"image/png,image/jpeg,image/webp,text/html;q=0.8"}});
    if(response.status>=300 && response.status<400 && response.headers.get("location")){
      await response.body?.cancel();url=certificateUrl(response.headers.get("location"),url);continue;
    }
    if(!response.ok)throw Error("The issuer did not make this image available. Upload it or use its direct image link.");
    const mime=(response.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
    if(["image/jpeg","image/png","image/webp"].includes(mime))return boundedBody(response,4*1024*1024);
    if(readPage || mime!=="text/html"){await response.body?.cancel();break;}
    const html=await (await boundedBody(response,512000)).text();
    let image="";
    for(const tag of html.match(/<meta\b[^>]{1,4096}>/gi)||[]){
      const attrs=Object.fromEntries(Array.from(tag.matchAll(/\b([\w:-]+)\s*=\s*(["'])(.*?)\2/gs),m=>[m[1].toLowerCase(),m[3]]));
      if(/^(?:og:image(?::secure_url)?|twitter:image(?::src)?)$/i.test(attrs.property||attrs.name||"") && attrs.content){image=attrs.content;break;}
    }
    if(!image)break;
    url=certificateUrl(image.replace(/&amp;/gi,"&"),url);readPage=true;
  }
  throw Error("No public certificate image was found. Paste its image link or upload a file.");
}
