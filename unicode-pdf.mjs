import bidiFactory from "bidi-js";
const bidi=bidiFactory();
const visualOrder=text=>/[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text)?bidi.getReorderedString(text,bidi.getEmbeddingLevels(text)):text;

const utf16 = value => value.split("").map(c=>c.charCodeAt(0).toString(16).padStart(4,"0")).join("").toUpperCase();
const hex = value => value.toString(16).padStart(2,"0").toUpperCase();

// The page image preserves browser shaping. Invisible Type 3 glyphs map back
// to the actual Unicode characters for extraction, including supplementary scripts.
export async function searchablePdf(PDFLib, visualPdf, pages, images=[]) {
  const {PDFDocument,PDFName}=PDFLib;
  const pdf=await PDFDocument.load(visualPdf);
  const {context}=pdf;
  const glyph=context.register(context.flateStream("500 0 d0"));
  for (const [index, lines] of pages.entries()) {
    const page=pdf.getPage(index);
    const image=images[index];
    if(image){
      const rgb=context.stream(image.bytes,{Type:"XObject",Subtype:"Image",ColorSpace:"DeviceRGB",
        Width:image.width,Height:image.height,BitsPerComponent:8,Filter:"FlateDecode"});
      const name=page.node.newXObject("PageImage",context.register(rgb));
      const {width,height}=page.getSize();
      page.node.addContentStream(context.register(context.flateStream(
        "q "+width+" 0 0 "+height+" 0 0 cm "+name+" Do Q\n")));
    }
    if(!lines.length)continue;
    const chars=[...new Set(lines.flatMap(line=>Array.from(visualOrder(line.text))))];
    const lookup=new Map();
    for(let offset=0;offset<chars.length;offset+=254){
      const group=chars.slice(offset,offset+254);
      const cmap=group.map((c,i)=>"<"+hex(i+1)+"> <"+utf16(c)+">");
      const mappings=[];
      for(let pos=0;pos<cmap.length;pos+=100){
        const entries=cmap.slice(pos,pos+100);
        mappings.push(entries.length+" beginbfchar\n"+entries.join("\n")+"\nendbfchar");
      }
      const unicode=context.register(context.flateStream("/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Unicode def\n/CMapType 2 def\n1 begincodespacerange\n<01> <FE>\nendcodespacerange\n"+mappings.join("\n")+"\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend"));
      const names=group.map((_,i)=>PDFName.of("u"+(i+1)));
      const charProcs=Object.fromEntries(names.map(name=>[name.decodeText(),glyph]));
      const font=context.register(context.obj({
        Type:"Font",Subtype:"Type3",FontBBox:[0,0,500,750],FontMatrix:[.001,0,0,.001,0,0],
        CharProcs:context.obj(charProcs),Encoding:{Type:"Encoding",Differences:[1,...names]},FirstChar:1,LastChar:group.length,
        Widths:group.map(()=>500),Resources:{},ToUnicode:unicode
      }));
      const key=page.node.newFontDictionary("Search",font).toString();
      group.forEach((c,i)=>lookup.set(c,{key,code:hex(i+1)}));
    }
    const commands=lines.map(({text,x,y,size,width})=>{
      let key="",encoded="";
      const runs=[];
      for(const char of visualOrder(text)){
        const next=lookup.get(char);
        if(next.key!==key && encoded){runs.push(key+" "+size+" Tf <"+encoded+"> Tj");encoded="";}
        key=next.key;encoded+=next.code;
      }
      if(encoded)runs.push(key+" "+size+" Tf <"+encoded+"> Tj");
      return "BT 3 Tr "+(width?Math.max(1,width/(Array.from(text).length*size*.5)*100).toFixed(2)+" Tz ":"")+"1 0 0 1 "+x+" "+y+" Tm "+runs.join(" ")+" ET";
    }).join("\n");
    page.node.addContentStream(context.register(context.flateStream(commands)));
  }
  return pdf.save();
}
