import React, {useLayoutEffect, useRef, useState} from "react";
import {animate, useMotionValue} from "framer-motion";

const caption = "Loading Reels";
const glyphs = "LOA01DING7RE4LS";
const clamp = n => Math.min(1, Math.max(0, n));

export function useEntrance(reduced) {
  const formation = useMotionValue(reduced ? 1 : 0);
  const expansion = useMotionValue(reduced ? 1 : 0);
  const [finished, setFinished] = useState(reduced);
  const [progress, setProgress] = useState(0);
  const stop = useRef(null);

  useLayoutEffect(() => {
    const root = document.documentElement;
    const stage = document.querySelector(".showcase");
    const logo = document.querySelector(".site-logo");
    const word = logo.querySelector(".brand-lines > span");
    const flying = document.querySelector(".flying-brand");
    let cancelled = false;
    let deal, reveal;
    const controller = new AbortController();
    const options = {signal:controller.signal};
    function unlock() {
      controller.abort();
      root.classList.remove("entering");
      stage.style.removeProperty("--intro");
      stage.style.removeProperty("--travel");
      stage.removeAttribute("data-framed");
    }
    const finish = () => {
      cancelled = true;
      deal?.stop();
      reveal?.stop();
      formation.set(1);
      expansion.set(1);
      unlock();
      setFinished(true);
    };
    stop.current = finish;
    if (reduced || finished || location.hash || window.scrollY > 0) {
      finish();
      return;
    }
    root.classList.add("entering");
    window.addEventListener("keydown", event => {
      if (event.key === "Escape" || event.key === "Tab") finish();
    },options);
    const block = event => event.preventDefault();
    for (const type of ["wheel","touchmove"]) {
      window.addEventListener(type,block,{...options,passive:false});
    }
    const characters = document.querySelector(".scramble");
    let previous = -1;
    const scramble = formation.on("change", value => {
      const frame = Math.floor(value * 28);
      if (previous === frame) return;
      previous = frame;
      characters.textContent = Array.from(caption, (letter,i) =>
        i < value * 20 || letter === " " ? letter : glyphs[(frame*7+i*3)%glyphs.length]).join("");
    });
    let target, startScale;
    function measure() {
      target = word.getBoundingClientRect();
      startScale = Math.min(2.6, innerWidth / (target.width * 1.65));
    }
    function draw(t) {
      const intro = clamp((t-.64)/.32);
      if (stage.style.getPropertyValue("--intro") !== String(intro)) {
        stage.style.setProperty("--intro",intro);
        root.style.setProperty("--nav-reveal",intro);
      }
      stage.style.setProperty("--travel",t);
      if(t>=.74 && !stage.hasAttribute("data-framed")) stage.setAttribute("data-framed","");
      const mix = clamp(t/.87);
      const x = 26 + (target.left - 26) * mix;
      const y = 24 + (target.top - 24) * mix;
      flying.style.transform = "translate3d("+x+"px,"+y+"px,0) scale("+(startScale+(1-startScale)*mix)+")";
    }
    measure();
    draw(0);
    window.addEventListener("resize",()=>{measure();draw(expansion.get());},options);
    const update = expansion.on("change",draw);
    const covers = [...stage.querySelectorAll("[data-priority] img")];
    const previews = [...stage.querySelectorAll("[data-priority] video[src]")];
    let loaded = 0;
    function ready() {
      if (!cancelled) setProgress(Math.round(++loaded * 100 / (covers.length + previews.length)));
    }
    const assets = [
      ...covers.map(img => img.decode().then(ready)),
      ...previews.map(video => new Promise((resolve,reject) => {
        if (video.readyState >= 2) return resolve();
        if (video.error) return reject();
        video.addEventListener("loadeddata",resolve,{...options,once:true});
        video.addEventListener("error",reject,{...options,once:true});
      }).then(ready)),
      document.fonts.ready.then(()=>{if(!cancelled){measure();draw(expansion.get());}}),
    ];
    deal = animate(formation,1,{duration:2.6,ease:"linear"});
    Promise.all([deal,Promise.allSettled(assets)]).then(([,results])=>{
      if (cancelled) return;
      // If a codec is unavailable keep the decoded stills, without inventing progress.
      if (results.some(asset=>asset.status==="rejected")) {
        finish();
        return;
      }
      reveal = animate(expansion,1,{duration:1.9,ease:[.5,0,.15,1],onComplete:finish});
    });
    return () => {
      cancelled = true;
      deal.stop();
      reveal?.stop();
      scramble();
      update();
      unlock();
      root.style.removeProperty("--nav-reveal");
    };
  },[reduced,finished,formation,expansion]);
  return {formation,expansion,finished,progress,skip:()=>stop.current?.()};
}

export function Loader({progress,skip}) {
  return <>
    <div className="veil" aria-hidden="true"/>
    <div className="flying-brand" aria-hidden="true">One Platform</div>
    <div className="loading-ui">
      <button type="button" className="skip-intro" onClick={skip}>Skip intro <span aria-hidden="true">↗</span></button>
      <div className="meter" role="progressbar" aria-label="Loading reels" aria-valuenow={progress}>
        <div className="scramble" aria-hidden="true">{caption}</div>
        <div className="counter" aria-hidden="true">
          {String(progress).padStart(3,"0").split("").map((digit,index)=>
            <span className="column" key={index}><span style={{transform:"translateY(-"+digit+"em)"}}>
              {[..."0123456789"].map(n=><span key={n}>{n}</span>)}
            </span></span>)}
          <span>%</span>
        </div>
      </div>
    </div>
  </>;
}
