// Rebuild static browser icons and 1200 x 630 social cards from the app's SVG,
// fonts and synthetic template examples. Run after installing Playwright and Edge.
import {createRequire} from "node:module";
import {readFile, writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_NODE_MODULE || "playwright");
const root=new URL("../",import.meta.url);
const mark=(await readFile(new URL("brand-mark.svg",root),"utf8")).replace(/<style>[\s\S]*?<\/style>/,"");
const toFile=file=>fileURLToPath(new URL("public/"+file,root));
const data=async(file,type)=>"data:"+type+";base64,"+(await readFile(file)).toString("base64");
const inter=await data(require.resolve("@fontsource-variable/inter/files/inter-latin-wght-normal.woff2"),"font/woff2");
const serif=await data(require.resolve("@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2"),"font/woff2");
const frames=await Promise.all([2,4,0].map(i=>data(toFile("reels/"+i+".jpg"),"image/jpeg")));
const browser=await chromium.launch({channel:process.env.CHROMIUM_CHANNEL||"msedge"});
try {
  const page=await browser.newPage({viewport:{width:1200,height:630}});
  const icons=[];
  for(const size of [16,32,48,64,180]){
    await page.setContent(`<style>body{margin:0}div{width:${size}px;aspect-ratio:1;display:grid;place-items:center;
      border-radius:${size===180?0:23}%;background:#101010;color:white}svg{width:${size<=32?78:72}%;height:auto}</style><div>${mark}</div>`);
    const png=await page.locator("div").screenshot({omitBackground:true});
    if(size>=64)await writeFile(toFile("one-platform-icon-"+size+".png"),png);
    if(size<=64)icons.push({size,png});
  }
  const header=Buffer.alloc(6+16*icons.length);
  header.writeUInt16LE(1,2);
  header.writeUInt16LE(icons.length,4);
  let offset=header.length;
  icons.forEach(({size,png},i)=>{
    const at=i*16+6;
    header[at]=header[at+1]=size;
    header.writeUInt16LE(1,at+4);
    header.writeUInt16LE(32,at+6);
    header.writeUInt32LE(png.length,at+8);
    header.writeUInt32LE(offset,at+12);
    offset+=png.length;
  });
  await writeFile(toFile("favicon.ico"),Buffer.concat([header,...icons.map(i=>i.png)]));
  for(const [file,heading,italic] of [
    ["one-platform-next-move","A résumé for","every role."],
    ["one-platform-guides","Job application","guides."]
  ]){
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>
    @font-face{font-family:Inter;src:url("${inter}");font-weight:100 900}
    @font-face{font-family:Instrument;src:url("${serif}");font-style:italic}
    *{box-sizing:border-box}body{margin:0;color:white;background:#101010;font:500 24px Inter}
    main{isolation:isolate;overflow:hidden;width:1200px;height:630px;position:relative;
      background:radial-gradient(ellipse 52% 93% at 82% 22%,#686868,#343434 43%,#131313 86%,#0d0d0d)}
    header{display:flex;align-items:center;gap:12px;position:absolute;top:66px;left:71px;font-size:33px;font-weight:625;letter-spacing:-1.6px}
    header svg{height:48px;width:auto}h1{margin:0;position:absolute;top:209px;left:69px;
      font:520 ${heading.length>13?79:94}px/.98 Inter;letter-spacing:-.081em}
    em{display:block;font:italic 131px/.99 Instrument;letter-spacing:-.042em;color:#e6e6e6}
    footer{position:absolute;bottom:67px;left:74px;font-size:24px;letter-spacing:-.035em;color:#ccc;font-weight:450}
    .fan{position:absolute;left:736px;top:85px;width:345px;height:614px}
    .fan img{position:absolute;inset:0;width:100%;border-radius:11px;filter:grayscale(1);
      transform-origin:30% 96%;transform:rotate(9deg);box-shadow:0 12px 48px #0007,0 1px 3px #0005}
    .fan img:first-child{transform:translate(-23px,90px) rotate(-8deg);filter:grayscale(1) brightness(.66)}
    .fan img:nth-child(2){transform:translate(-8px,43px) rotate(.6deg);filter:grayscale(1) brightness(.84)}
    .arc{position:absolute;inset:0;z-index:-1}
    </style>
    <main>
     <svg class="arc" width="1200" height="630" fill="none" stroke="#fff" stroke-opacity=".14">
      ${Array.from({length:18},(_,i)=>'<path d="M 0 '+(433+i*5)+' C 405 '+(719+i*14)+' 694 '+(415+i*9)+' 1210 '+(103+i*15)+'"/>').join("")}
     </svg>
     <header>${mark} One Platform</header>
     <h1>${heading}<em>${italic}</em></h1>
     <footer>oneplatformcareers.com</footer>
     <div class="fan">${frames.map(src=>'<img alt="" src="'+src+'">').join("")}</div>
    </main>`);
    await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(img=>img.decode()))});
    await page.screenshot({path:toFile(file+".jpg"),type:"jpeg",quality:94});
  }
}finally{await browser.close()}
