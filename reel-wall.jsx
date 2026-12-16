import React, {useLayoutEffect, useRef, useState} from "react";
import {createPortal} from "react-dom";
import {createRoot} from "react-dom/client";
import {useMotionValue, useSpring, useReducedMotion} from "framer-motion";
import {Loader, useEntrance} from "./reel-loader.jsx";
import {SLOTS, STEP, reelPose, reelScene} from "./reel-pose.mjs";

const reelExamples = [
  ["folio", "Olivia Bennett", "Product Designer"],
  ["minimal", "Ethan Cole", "Software Engineer"],
  ["studio", "Noah Williams", "Product Manager"],
  ["executive", "Emma Collins", "Marketing Director"],
  ["ledger", "Sophia Patel", "Data Analyst"],
  ["left", "Owen Evans", "UX Researcher"],
  ["axis", "Leo Anderson", "Creative Director"],
  ["classic", "Amelia Davis", "Strategy Consultant"],
  ["studio", "Mia Brooks", "Product Designer"],
  ["compact", "Ella Baker", "Project Manager"],
  ["modern", "Nathan Scott", "Data Engineer"],
  ["centred", "Lily Murphy", "Financial Analyst"],
  ["ledger", "Lucas Walker", "Software Engineer"],
  ["sidebar", "Isla Nguyen", "Marketing Director"],
  ["split", "Eli Parker", "Data Analyst"],
  ["folio", "Ava Garcia", "UX Researcher"],
  ["minimal", "Daniel Kim", "Strategy Consultant"],
  ["axis", "James Miller", "Product Manager"],
  ["executive", "Sophie Hayes", "Project Manager"],
  ["studio", "Grace Morgan", "Creative Director"],
];
// Static A4 samples extend only the design gallery. The animated cylinder
// keeps its original video indices, order and recycling period.
const pairedSamples=["atlas","quill","meridian","forma","charter","linear","pavilion","signal","summit","harbor","journal","vector","grove","quartz","north"];
const examples=[...reelExamples,...pairedSamples.map(id=>[id,"Alex Morgan","Product Analyst"])];
const wrap = n => ((n % reelExamples.length) + reelExamples.length) % reelExamples.length;
const title = id => ({left:"Left-aligned",split:"Split header"}[id] || id[0].toUpperCase()+id.slice(1));
const asset = i => "/cv-assets/reel-"+i;
const initial = slot => wrap(slot >= SLOTS/2 ? slot-SLOTS : slot);
const templatePath = id => "/resume-builder?template="+id;
const describe = ([id,name,role]) => title(id)+" résumé template, "+role+" example by "+name;
const slots = Array.from({length:SLOTS}, (_,i)=>i);
function PrintedFallback({index}) {
  return <span className="print-backup" aria-hidden="true">
      <b>{examples[index][1]}</b><span>{examples[index][2]}</span>
      <i>Profile</i><i>Experience</i><i>Education</i><i>Skills</i>
    </span>;
}

function Card({slot,reduced}) {
  const i = initial(slot);
  const priority = !reduced && Math.min(slot,SLOTS-slot) <= 2;
  const preload = useRef(priority && !matchMedia("(max-width: 900px), (pointer: coarse)").matches && document.documentElement.classList.contains("entering")).current;
  return <a className="reel" draggable="false" href={templatePath(examples[i][0])}
    aria-label={describe(examples[i])} data-index={i} data-priority={priority || undefined}>
    <PrintedFallback index={i}/>
    <img onError={e=>e.currentTarget.hidden=true} onLoad={e=>e.currentTarget.hidden=false}
      alt={describe(examples[i])} draggable="false" loading="eager" fetchPriority={slot===0?"high":"low"} src={asset(i)+".jpg"} width="486" height="864"/>
    <video muted playsInline loop onPlaying={e=>showFrame(e.currentTarget)}
      onWaiting={e=>e.currentTarget.classList.remove("ready")}
      onPause={e=>e.currentTarget.classList.remove("ready")} preload={preload?"auto":"none"} aria-hidden="true"
      src={preload ? asset(i)+".mp4" : undefined}/>
  </a>;
}

function setStyle(el,key,value) {
  if(el.style.getPropertyValue(key)!==value) el.style.setProperty(key,value);
}
// Keep the cover visible until the compositor has an actual video frame.
function showFrame(video) {
  const src=video.currentSrc;
  const ready=()=>{
    if(!video.paused && video.readyState>=2 && src===video.currentSrc) video.classList.add("ready");
  };
  if(video.requestVideoFrameCallback) video.requestVideoFrameCallback(ready);
  else ready();
}

function setExample(card,index) {
  const example=examples[index];
  const video=card.querySelector("video");
  video.pause();
  video.classList.remove("ready");
  if(video.hasAttribute("src")){
    video.removeAttribute("src");
    video.load();
  }
  card.querySelector(".print-backup b").textContent=example[1];
  card.querySelector(".print-backup span").textContent=example[2];
  const image=card.querySelector("img");
  image.hidden=true;
  image.alt=describe(example);
  image.src=asset(index)+".jpg";
  card.dataset.index=index;
  card.href=templatePath(example[0]);
  card.setAttribute("aria-label",image.alt);
}

// Both galleries start moving on their own. Reduced motion keeps the still
// covers, skips the entrance and slows the glide.
const motionSpeed=reduced=>reduced ? .55 : 1;

// One occurrence of each design. Wrap outside the viewport so the same link
// stays attached to its preview while the strip moves in either direction.
const designs=examples.map((_,i)=>i).filter(i=>examples.findIndex(([id])=>id===examples[i][0])===i);
function Gallery({reduced,openSample,previewOpen}) {
  const track=useRef(null), position=useRef(0), target=useRef(0), drag=useRef(null), moved=useRef(false);
  const [active,setActive]=useState(0);
  const advance=step=>{target.current=Math.round(target.current)+step;};
  useLayoutEffect(()=>{
    const rail=track.current, cards=[...rail.children], count=cards.length;
    let visible=false, raf, last=0, previous, stride, currentIndex;
    function draw(now){
      raf=0;
      const dt=Math.min(48,now-last);
      last=now;
      const moving=!previewOpen && !drag.current && !rail.querySelector(":focus-visible");
      if(moving) target.current+=dt*motionSpeed(reduced)/4900;
      const diff=target.current-position.current;
      position.current+=reduced || Math.abs(diff)<.0002 ? diff : diff*(1-Math.exp(-dt/(drag.current?40:140)));
      const pos=position.current;
      if(previous!==pos){
        previous=pos;
        const centre=((Math.round(pos)%count)+count)%count;
        if(currentIndex!==centre){currentIndex=centre;setActive(centre);}
        cards.forEach((card,i)=>{
          const x=i-pos-count*Math.round((i-pos)/count);
          const phase=x*.95;
          const transform="translate3d("+(x*stride).toFixed(2)+"px,"+(Math.sin(phase)*22).toFixed(2)+"px,0) rotate("+(Math.sin(phase*.75)*4).toFixed(2)+"deg)";
          setStyle(card,"transform",transform);
          if(card.tabIndex!==(i===centre?0:-1)) card.tabIndex=i===centre?0:-1;
        });
      }
      if(visible && !document.hidden) raf=requestAnimationFrame(draw);
    }
    function refresh(){
      if(raf) cancelAnimationFrame(raf);
      stride=cards[0].offsetWidth+Math.max(22,rail.clientWidth*.025);
      previous=undefined;
      draw(performance.now());
    }
    const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;refresh();});
    const resize=new ResizeObserver(refresh);
    resize.observe(rail);
    observer.observe(rail);
    document.addEventListener("visibilitychange",refresh);
    refresh();
    return ()=>{observer.disconnect();resize.disconnect();document.removeEventListener("visibilitychange",refresh);cancelAnimationFrame(raf);};
  },[previewOpen,reduced]);
  const id=examples[designs[active]][0];
  return <>
    <div ref={track} className="design-wave" role="region" aria-label="Browse designs" aria-roledescription="carousel"
      onPointerDown={e=>{
        if(!e.isPrimary || e.button!==0) return;
        moved.current=false;
        drag.current={id:e.pointerId,x:e.clientX,from:position.current};
      }}
      onPointerMove={e=>{
        const start=drag.current;
        if(!start || e.pointerId!==start.id) return;
        const dx=e.clientX-start.x;
        if(Math.abs(dx)<6 && !moved.current) return;
        moved.current=true;
        e.currentTarget.setPointerCapture(start.id);
        target.current=start.from-dx/(e.currentTarget.firstElementChild.offsetWidth+22);
      }}
      onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}
      onPointerLeave={e=>{if(!e.currentTarget.hasPointerCapture(e.pointerId)) drag.current=null;}}>
      {designs.map(i=><a key={i} className={i>=reelExamples.length?"paired-sample":undefined} href={templatePath(examples[i][0])} draggable="false" aria-label={describe(examples[i])}
        onClick={e=>moved.current && e.detail ? e.preventDefault() : openSample(e,i)}>
        <PrintedFallback index={i}/>
        <img onLoad={e=>e.currentTarget.hidden=false} onError={e=>e.currentTarget.hidden=true}
          loading={i>=reelExamples.length?"lazy":"eager"} fetchPriority="low" src={asset(i)+".jpg"} alt={describe(examples[i])} draggable="false" width="486" height={i>=reelExamples.length?687:864}/>
        <span>{title(examples[i][0])} ↗</span>
      </a>)}
    </div>
    <div className="gallery-actions">
      <button type="button" aria-label="Previous design" onClick={()=>advance(-1)}>←</button>
      <a href={templatePath(id)} onClick={e=>openSample(e,designs[active])}>Preview {title(id)} ↗</a>
      <button type="button" aria-label="Next design" onClick={()=>advance(1)}>→</button>
    </div>
  </>;
}

const slotDuration=3200;
function Wall() {
  const reduced=useReducedMotion();
  // Render the final layout on the first frame. The cinematic intro is
  // still available at /?intro=1 without blocking normal visitors.
  const entrance=useRef(document.documentElement.classList.contains("entering"));
  const {formation,expansion,progress,finished,skip}=useEntrance(reduced || !entrance.current);
  const ring=useRef(null);
  const viewport=useRef(null);
  const target=useMotionValue(0);
  const rotation=useSpring(target,{stiffness:150,damping:25,mass:.85});
  const spin=useRef(null);
  const automaticAngle=()=>-STEP*(spin.current?.currentTime || 0)/slotDuration;
  const [enlarged,setEnlarged]=useState(null);
  const dialog=useRef(null);
  function openSample(event,index) {
    if(event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
    event.preventDefault();
    setEnlarged(index);
    dialog.current.showModal();
  }
  const drag=useRef(null);
  const moved=useRef(false);
  function turn(degrees) {
    target.set(target.get()+degrees);
  }
  function step(direction) {
    const angle=automaticAngle()+target.get();
    turn((Math.round(angle/STEP)-direction)*STEP-angle);
  }

  // Let the browser rotate the whole cylinder continuously, even while
  // decoding video. Its clock also drives recycling, hit targets and playback.
  useLayoutEffect(()=>{
    const orbit=ring.current.firstElementChild;
    const sweep=orbit.animate([{transform:"rotateY(0deg)"},{transform:"rotateY(-360deg)"}],
      {duration:SLOTS*slotDuration,iterations:Infinity,easing:"linear"});
    sweep.playbackRate=motionSpeed(reduced);
    if(formation.get()<1)sweep.pause();
    spin.current=sweep;
    return ()=>sweep.cancel();
  },[reduced,formation]);

  useLayoutEffect(()=>{
    const node=ring.current;
    const frame=viewport.current;
    const cards=Array.from(node.firstElementChild.children,(el,slot)=>({
      el,slot,index:Number(el.dataset.index),video:el.querySelector("video"),playing:false
    }));
    const events=new AbortController();
    let wheelStart=0,lastWheel=0;
    const wheel=e=>{
      if(!finished || e.ctrlKey) return;
      const delta=Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY;
      if(!delta) return;
      if(!lastWheel || e.timeStamp-lastWheel>200) wheelStart=e.timeStamp;
      lastWheel=e.timeStamp;
      // Let a continuous vertical scroll carry the visitor past the gallery.
      if(Math.abs(e.deltaY)>Math.abs(e.deltaX) && (window.scrollY>5 || e.timeStamp-wheelStart>480)) return;
      e.preventDefault();
      turn(delta*(e.deltaMode===1?1.5:.085));
    };
    frame.addEventListener("wheel",wheel,{passive:false,signal:events.signal});
    let visible=true;
    const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;});
    observer.observe(frame);
    const compact=matchMedia("(max-width: 900px), (pointer: coarse)");
    // The lower gallery deduplicates template IDs. Warm any remaining
    // examples with no image in either initial set before the first swap.
    examples.forEach((_,i)=>{
      if(designs.includes(i) || cards.some(card=>card.index===i)) return;
      const cover=new Image();
      cover.fetchPriority="low";
      cover.src=asset(i)+".jpg";
      cover.decode?.().catch(()=>{});
    });

    const cardObserver=new IntersectionObserver(entries=>{
      for (const entry of entries) {
        const card=cards.find(item=>item.el===entry.target);
        card.inView=entry.isIntersecting;
      }
    });
    cards.forEach(card=>cardObserver.observe(card.el));
    let raf,previousAngle,previousManual,previousExpansion,previousFormation;
    function tick() {
      raf=requestAnimationFrame(tick);
      const f=formation.get(), e=expansion.get();
      const canMove=visible && !document.hidden && !dialog.current.open;
      const running=f>=1 && canMove && !drag.current && !frame.querySelector(":focus-visible");
      const sweep=spin.current;
      if(running && sweep.playState!=="running")sweep.play();
      if(!running && sweep.playState==="running")sweep.pause();
      const manual=reduced?target.get():rotation.get();
      const angle=automaticAngle()+manual;
      const scene=reelScene(e);
      const layoutChanged=manual!==previousManual || e!==previousExpansion || f!==previousFormation;
      const dirty=layoutChanged || angle!==previousAngle;
      if(e!==previousExpansion) {
        setStyle(node,"--tilt",scene.tilt+"deg");
        setStyle(node,"--roll",scene.roll+"deg");
        setStyle(node,"--depth",scene.perspective+"px");
        setStyle(node,"--size",String(scene.scale));
      }
      const centre=wrap(Math.round(-angle/STEP));
      for(const card of cards) {
        const rawAngle=card.slot*STEP+angle;
        const turnCount=Math.floor((rawAngle+180)/360);
        const relative=rawAngle-turnCount*360;
        const index=wrap(card.slot-turnCount*SLOTS);
        if(dirty) {
          // The orbit already supplies the automatic yaw. Keep local poses
          // static between gestures and compute visibility in camera space.
          const localAngle=card.slot*STEP+manual;
          const pose=reelPose(rawAngle,f,scene);
          if((pose.behindCamera || reduced) && card.index!==index) {
            setExample(card.el,index);
            card.index=index;
          }
          if(layoutChanged){
            const local=angle===manual?pose:reelPose(localAngle,f,scene);
            setStyle(card.el,"--pose","translate3d("+local.x.toFixed(3)+"px,0,"+local.z.toFixed(3)+"px) rotateY("+local.yaw.toFixed(4)+"deg)");
          }
          setStyle(card.el,"visibility",pose.behindCamera?"hidden":"visible");
          if(!pose.behindCamera) {
            // The exterior of the ring is visible only during the deal.
            const exterior = scene.radius ** 2 < scene.perspective * pose.z * Math.cos(scene.tilt * Math.PI / 180);
            if(exterior!==card.exterior) {
              card.el.classList.toggle("exterior",exterior);
              card.exterior=exterior;
            }
            const distance = (scene.perspective - pose.z) / scene.perspective;
            const fade = Math.max(0,Math.min(1,(distance - .25) * 4));
            setStyle(card.el,"opacity",String(pose.appear * fade));
          }
          const reachable=finished && card.index===centre && !pose.behindCamera;
          if(card.el.tabIndex!==(reachable?0:-1)) card.el.tabIndex=reachable?0:-1;
        }
        // Keep the covers moving from the first paint. Start decoding only
        // on desktop. On phones the rotating printed covers stay in one layer.
        const play=finished && !reduced && canMove && sweep.currentTime>120 &&
          !compact.matches && Math.abs(relative)<35 && Boolean(card.inView);
        if(play!==card.playing) {
          card.playing=play;
          if(play) {
            if(!card.video.hasAttribute("src")) card.video.src=asset(card.index)+".mp4";
            card.video.play().catch(()=>{});
          } else card.video.pause();
        }
      }
      previousAngle=angle;
      previousManual=manual;
      previousExpansion=e;
      previousFormation=f;
    }
    tick();
    return ()=>{
      events.abort();
      observer.disconnect();
      cardObserver.disconnect();
      cancelAnimationFrame(raf);
      cards.forEach(card=>card.video.pause());
    };
  },[finished,reduced,formation,expansion,target,rotation]);

  function down(event) {
    if(!finished || !event.isPrimary || event.button!==0) return;
    event.target.setPointerCapture(event.pointerId);
    moved.current=false;
    drag.current={id:event.pointerId,x:event.clientX};
  }
  function move(event) {
    const start=drag.current;
    if(!start || start.id!==event.pointerId) return;
    const delta=event.clientX-start.x;
    if(!moved.current && Math.abs(delta)<5) return;
    moved.current=true;
    event.currentTarget.setPointerCapture(start.id);
    start.x=event.clientX;
    turn(-delta*(innerWidth < 600 ? .14 : .085));
  }
  const up=()=>{drag.current=null;};
  return <>
    {!finished && <Loader progress={progress} skip={skip}/>}
    <div className="wall" ref={viewport} role="region" aria-label="Résumé templates" aria-roledescription="carousel"
      onKeyDown={e=>{
        if(e.key==="ArrowLeft" || e.key==="ArrowRight"){
          e.preventDefault();
          step(e.key==="ArrowRight"?1:-1);
        }
      }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onPointerLeave={up} onLostPointerCapture={e=>{if(e.target===viewport.current)up();}}
      onClick={e=>{
        if(moved.current && e.detail) return e.preventDefault();
        const card=e.target.closest(".reel");
        if(card) openSample(e, Number(card.dataset.index));
      }}>
      <div className="camera"><div className="ring" ref={ring}>
        <div className="reel-orbit">{slots.map(slot=><Card slot={slot} key={slot} reduced={reduced}/>)}</div>
      </div></div>
    </div>
    {createPortal(<Gallery reduced={reduced} openSample={openSample} previewOpen={enlarged!==null}/>,
      document.getElementById("template-gallery"))}
    <dialog ref={dialog} className="sample-dialog" aria-label="Template preview"
      onClose={()=>setEnlarged(null)} onClick={e=>{if(e.target===dialog.current) dialog.current.close();}}>
      {enlarged!==null && <div className={enlarged>=reelExamples.length?"paired-sample":undefined}>
        <PrintedFallback index={enlarged}/>
        <img key={enlarged} onError={e=>e.currentTarget.hidden=true} alt={describe(examples[enlarged])} src={asset(enlarged)+".jpg"}/>
        <button type="button" aria-label="Close preview" onClick={()=>dialog.current.close()}>×</button>
        <a href={templatePath(examples[enlarged][0])}>Use this template ↗</a>
      </div>}
    </dialog>
  </>;
}

createRoot(document.getElementById("reel-root")).render(<Wall/>);
