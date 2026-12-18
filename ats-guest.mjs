// Only the latest encrypted result in this tab is available for signup.
const pending="ats:register", prefix="ats:transfer:";
const expiresIn=60*60*1000;
const recordKey=secret=>prefix+secret.slice(0,16);
const keyFor=secret=>crypto.subtle.importKey("raw",Uint8Array.from(secret.match(/../g),v=>parseInt(v,16)),"AES-GCM",false,["encrypt","decrypt"]);
function cleanup(){
  for(const name of Object.keys(localStorage)){
    if(!name.startsWith(prefix))continue;
    try{if(JSON.parse(localStorage.getItem(name)).expires>Date.now())continue;}catch{}
    localStorage.removeItem(name);
  }
}
export async function saveGuest(result){
    forgetGuest();
    cleanup();
    const secret=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const expires=Date.now()+expiresIn;
    const bytes=new TextEncoder().encode(JSON.stringify({result,expires}));
    const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv},await keyFor(secret),bytes);
    let data="";
    const cipher=new Uint8Array(encrypted);
    for(let i=0;i<cipher.length;i+=8192)data+=String.fromCharCode(...cipher.subarray(i,i+8192));
    localStorage.setItem(recordKey(secret),JSON.stringify({iv:[...iv],data:btoa(data),expires}));
    sessionStorage.setItem(pending,secret);
}
export async function recoverGuest(accountSecret){
  try{
    cleanup();
    const secret=accountSecret || sessionStorage.getItem(pending);
    if(!secret || !/^[a-f0-9]{64}$/.test(secret))return;
    const name=recordKey(secret),item=JSON.parse(localStorage.getItem(name));
    if(!item)return;
    const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:new Uint8Array(item.iv)},await keyFor(secret),Uint8Array.from(atob(item.data),c=>c.charCodeAt(0)));
    const {result,expires}=JSON.parse(new TextDecoder().decode(plain));
    if(accountSecret){
      localStorage.removeItem(name);
      sessionStorage.removeItem(pending);
    }
    if(expires>Date.now())return result;
  }catch{ /* Missing or expired data never consumes an account check. */ }
}
export function forgetGuest(){
  try{
    const secret=sessionStorage.getItem(pending);
    if(secret)localStorage.removeItem(recordKey(secret));
    sessionStorage.removeItem(pending);
  }catch{}
}
