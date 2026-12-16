// The art is decorative and isolated from sheets, exports and interactive controls.
const motion = matchMedia("(prefers-reduced-motion: no-preference)");
const pointer = matchMedia("(hover: hover) and (pointer: fine)");
const svgNS = "http://www.w3.org/2000/svg";
function svgElement(name, attrs) {
  const el=document.createElementNS(svgNS,name);
  for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
  return el;
}

// Two families of contour lines twist through a common waist. All geometry
// is static. Only the two groups and their wrapper move.
function ribbon(host) {
  const frame=document.createElement("span");
  frame.className="op-ribbon";
  frame.setAttribute("aria-hidden","true");
  const svg=svgElement("svg",{viewBox:"0 0 760 340",preserveAspectRatio:"none",fill:"none",stroke:"currentColor"});
  for(const direction of [1,-1]){
    const band=svgElement("g",{"stroke-width":direction===1?1.05:.75});
    const lines=[];
    for(let i=0;i<31;i++){
      const t=i/30;
      const y=direction===1?0:36;
      lines.push("M -40 "+(269-143*t+y)+" C 139 "+(60+385*t)+" 231 "+(420-370*t)+
        " 372 "+(174+22*t+y)+" S 564 "+(-136+520*t)+" 800 "+(155-160*t+y));
    }
    band.append(svgElement("path",{d:lines.join(" ")}));
    svg.append(band);
  }
  frame.append(svg);
  host.append(frame);
  if(!pointer.matches)return;
  let tick=0;
  host.addEventListener("pointermove",e=>{
    if(!motion.matches || tick || e.pointerType!=="mouse")return;
    tick=requestAnimationFrame(()=>{
      tick=0;
      const rect=host.getBoundingClientRect();
      svg.style.translate=((e.clientX-rect.left)/rect.width-.5)*24+"px "+((e.clientY-rect.top)/rect.height-.5)*18+"px";
    });
  },{passive:true});
  host.addEventListener("pointerleave",()=>{
    cancelAnimationFrame(tick);
    tick=0;
    svg.style.removeProperty("translate");
  });
}
document.querySelectorAll(".showcase,.workspace .feature,body>.mast:not(.op-tool-banner),.first-look,.guide-hero,.studio #enhance-editor-nav").forEach(ribbon);

// The guided builder mounts after studio data arrives. Only observe the
// editor's own children until the guide header exists, never the document.
const editor=document.querySelector(".studio .editor-pane");
if(editor && location.pathname==="/resume-builder"){
  const observeGuide=new MutationObserver(attachGuide);
  function attachGuide(){
    const header=editor.querySelector(".guide-top");
    if(!header)return;
    observeGuide.disconnect();
    ribbon(header);
  }
  observeGuide.observe(editor,{childList:true});
  attachGuide();
}

// A single sliding surface follows keyboard focus or the pointer. The
// active page remains separately marked, even when scripting is disabled.
const nav=document.getElementById("op-main-menu");
if(nav){
  const narrow=matchMedia("(width < 1100px)");
  function pointTo(link){
    if(narrow.matches || !motion.matches || !link || link.hasAttribute("aria-current")){
      nav.classList.remove("op-tracking");
      return;
    }
    nav.style.setProperty("--track-left",link.offsetLeft+"px");
    nav.style.setProperty("--track-width",link.offsetWidth+"px");
    nav.classList.add("op-tracking");
  }
  nav.addEventListener("pointerover",e=>pointTo(e.target.closest("a")));
  nav.addEventListener("pointerleave",()=>pointTo(null));
  nav.addEventListener("focusin",e=>pointTo(e.target.closest("a")));
  nav.addEventListener("focusout",()=>pointTo(null));
  window.addEventListener("resize",()=>pointTo(null),{passive:true});
  motion.addEventListener("change",()=>pointTo(null));
}

// Replay only on deliberate tool switches, never on a keystroke or an
// automatic save. Native controls keep their normal activation behaviour.
document.addEventListener("click",event=>{
  if(!motion.matches)return;
  const target=event.target.closest(".editor-tabs button,.workspace .switcher button");
  if(!target)return;
  requestAnimationFrame(()=>{
    const panel=target.matches(".editor-tabs button")?
      document.getElementById(target.getAttribute("aria-controls")):
      document.querySelector(".workspace .paper:not([hidden])");
    if(!panel || panel.hidden)return;
    panel.animate([{opacity:.55,translate:"0 5px"},{opacity:1,translate:"0 0"}],
      {duration:255,easing:"cubic-bezier(.2,.8,.2,1)"});
  });
});
