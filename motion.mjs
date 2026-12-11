// One Platform motion layer, shared on every page.
// Uses GSAP (ScrollTrigger, SplitText) and Lenis, loaded from /cv-assets before this file, and vanilla
// ports of a few react-bits effects (SplitText, BlurText, SpotlightCard, Squares, Magnet, ClickSpark).
// Nothing here changes what a page does: it only animates. With html.op-still, or if a library
// is missing, every page works and shows everything as before.
(() => {
  const root = document.documentElement;
  const reduce = document.documentElement.classList.contains("op-still");
  const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const showcase = root.dataset.motion === "showcase";
  const gsap = window.gsap;
  const ready = fn => document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", fn, {once: true}) : fn();
  const show = nodes => nodes.forEach(n => { n.style.visibility = "visible"; });
  /* Areas that re-render constantly (résumé previews, editors) are never animated. */
  const QUIET = ".doc,.paper,.sheet,.preview-pane,.preview-scroll,.pagedjs_pages,[contenteditable],.reel,.op-route,.op-sparks";
  const quiet = el => !el || el.closest?.(QUIET) != null;

  ready(() => {
    routeBar();
    headerScroll();
    const splits = [...document.querySelectorAll("[data-op-split]")];
    if (reduce) return show(splits);
    spotlight();
    if (fine) sparks();
    if (!gsap) return show(splits);
    if (window.ScrollTrigger) gsap.registerPlugin(window.ScrollTrigger);
    if (window.SplitText) gsap.registerPlugin(window.SplitText);
    if (window.Flip) gsap.registerPlugin(window.Flip);
    const lenis = showcase ? smoothScroll() : null;
    splitHeadings(splits);
    if (showcase) { scenes(); depthScroll(); scrollReveals(); blurHeadings(); field(); scrubs(); }
    if (fine) magnets();
    if (fine) tilt();
    dashboard();
    if (!showcase) pageScene();
    pills();
    panels();
    liveLists();
    accordions();
    liveText();
    flipScopes();
    if (lenis && window.ScrollTrigger) requestAnimationFrame(() => window.ScrollTrigger.refresh());
  });

  /* ---------- Tabs and segmented controls: the active highlight slides between options ---------- */
  function pills() {
    const groups = document.querySelectorAll(".switcher,.desk-tabs,.preview-modes,.seg,[role=tablist],.editor-tabs,.status-switch,.tabs-aa,.op-pills,.op-header .op-tools");
    const ACTIVE = ":is([aria-pressed=true],[aria-selected=true],[aria-current]:not([aria-current=false]))";
    for (const group of groups) {
      if (quiet(group) || group.querySelector(":scope > .op-pill")) continue;
      const items = [...group.children].filter(el => el.matches("button,a,[role=tab],label"));
      if (items.length < 2) continue;
      const active = items.find(el => el.matches(ACTIVE));
      if (!active) continue;
      // Read the active option's final colours, not a value halfway through a CSS transition.
      const transition = active.style.transition;
      active.style.transition = "none";
      const style = getComputedStyle(active);
      const nav = group.matches(".op-tools");
      const paint = nav ? "#ffffff" : style.backgroundColor, radius = nav ? "999px" : style.borderRadius, shadow = nav ? "none" : style.boxShadow;
      active.style.transition = transition;
      if (!paint || paint === "transparent" || /rgba\(.*,\s*0\)$/.test(paint)) continue;
      const pill = document.createElement("span");
      pill.className = "op-pill"; pill.setAttribute("aria-hidden", "true");
      Object.assign(pill.style, {background: paint, borderRadius: radius, boxShadow: shadow});
      if (getComputedStyle(group).position === "static") group.style.position = "relative";
      group.prepend(pill);
      group.classList.add("op-pill-group");
      let first = true;
      const place = () => {
        const on = items.find(el => el.matches(ACTIVE));
        if (!on || !on.offsetParent) { gsap.to(pill, {autoAlpha: 0, duration: 0.2}); return; }
        const box = {x: on.offsetLeft, y: on.offsetTop, width: on.offsetWidth, height: on.offsetHeight, autoAlpha: 1};
        if (first) { gsap.set(pill, box); first = false; }
        else gsap.to(pill, {...box, duration: 0.5, ease: "expo.out", overwrite: true});
      };
      place();
      new MutationObserver(place).observe(group, {subtree: true, attributes: true, attributeFilter: ["aria-pressed", "aria-selected", "aria-current"]});
      new ResizeObserver(() => { first = true; place(); }).observe(group);
    }
  }

  /* ---------- Panels: anything that appears (hidden removed) eases in ---------- */
  function panels() {
    new MutationObserver(records => {
      for (const r of records) {
        const el = r.target;
        if (el.hidden || r.oldValue === null || quiet(el) || el.closest("[data-op-own]") || !el.closest("main,.op-header,body > section")) continue;
        if (el.matches("[role=status],[role=alert],.sr,.sr-only,option") || el.offsetHeight < 48) continue;
        gsap.fromTo(el, {autoAlpha: 0, y: 16, rotationX: -9, z: -60, transformPerspective: 1200, transformOrigin: "50% 0%"},
          {autoAlpha: 1, y: 0, rotationX: 0, z: 0, duration: 0.6, ease: "power3.out", overwrite: "auto", clearProps: "opacity,visibility,transform"});
        const kids = [...el.children].filter(k => k.offsetHeight > 0).slice(0, 8);
        if (kids.length > 1) gsap.from(kids, {y: 10, opacity: 0, duration: 0.45, ease: "power3.out", stagger: 0.04, delay: 0.05, clearProps: "opacity,transform"});
      }
    }).observe(document.body, {subtree: true, attributes: true, attributeFilter: ["hidden"], attributeOldValue: true});
  }

  /* ---------- Lists: new results and cards rise in, staggered ---------- */
  function liveLists() {
    const ITEM = "li,article,tr,.job,.card,.tool,.result,.chip,.project,.entry,[data-op-item]";
    const lastBurst = new WeakMap();
    let pending = [], scheduled = false;
    const flush = () => {
      scheduled = false;
      const batch = pending.filter(el => el.isConnected && el.offsetParent && el.getBoundingClientRect().top < innerHeight);
      pending = [];
      if (!batch.length) return;
      gsap.from(batch.slice(0, 14), {y: 22, rotationX: 14, z: -40, transformPerspective: 900, transformOrigin: "50% 100%", opacity: 0,
        duration: 0.65, ease: "power3.out", stagger: 0.045, clearProps: "opacity,transform"});
    };
    new MutationObserver(records => {
      const now = performance.now();
      for (const r of records) {
        const parent = r.target;
        if (!r.addedNodes.length || quiet(parent) || !parent.closest?.("main") || parent.closest("[data-op-flip]")) continue;
        // A list that re-renders on every keystroke animates only its first render.
        const previous = lastBurst.get(parent) || 0;
        lastBurst.set(parent, now);
        if (now - previous < 1200) continue;
        for (const n of r.addedNodes) if (n.nodeType === 1 && n.matches(ITEM)) pending.push(n);
      }
      if (pending.length && !scheduled) { scheduled = true; requestAnimationFrame(flush); }
    }).observe(document.body, {subtree: true, childList: true});
  }

  /* ---------- Accordions: <details> content opens smoothly ---------- */
  function accordions() {
    document.addEventListener("toggle", e => {
      const d = e.target;
      if (!(d instanceof HTMLDetailsElement) || !d.open || quiet(d)) return;
      const body = [...d.children].filter(k => k.tagName !== "SUMMARY");
      if (!body.length) return;
      gsap.fromTo(body, {opacity: 0, y: -8}, {opacity: 1, y: 0, duration: 0.4, ease: "power3.out", stagger: 0.03, clearProps: "opacity,transform"});
    }, true);
  }

  /* ---------- Live text (headlines and scores that change in place) blurs into its new value ---------- */
  function liveText() {
    const regions = [...document.querySelectorAll("main [aria-live] :is(h1,h2,h3,p,strong,b,.score,.big), main :is(h1,h2,h3,.score,.big)[aria-live]")]
      .filter(el => !quiet(el));
    for (const el of regions) {
      let last = el.textContent;
      new MutationObserver(() => {
        if (el.textContent === last) return;
        last = el.textContent;
        gsap.fromTo(el, {opacity: 0, y: 6, filter: "blur(6px)"}, {opacity: 1, y: 0, filter: "blur(0px)", duration: 0.45, ease: "power2.out", overwrite: true, clearProps: "opacity,transform,filter"});
      }).observe(el, {childList: true, characterData: true, subtree: true});
    }
  }

  /* ---------- Flip: layout changes inside these areas animate from the old layout to the new one ---------- */
  function flipScopes() {
    const Flip = window.Flip;
    if (!Flip) return;
    const scopes = [...document.querySelectorAll("[data-op-flip]")];
    if (!scopes.length) return;
    // Record positions before the page's own click or drop handler changes the layout, then animate after it has.
    const capture = e => {
      if (e.type === "click" && !e.target.closest?.("button,[role=button]")) return;
      const targets = scopes.filter(s => s.offsetParent).flatMap(s => [...s.querySelectorAll(s.dataset.opFlip || ":scope > *")]);
      if (!targets.length || targets.length > 120) return;
      const state = Flip.getState(targets);
      requestAnimationFrame(() => Flip.from(state, {duration: 0.6, ease: "expo.out", prune: true, simple: true}));
    };
    document.addEventListener("click", capture, true);
    document.addEventListener("drop", capture, true);
  }

  /* ---------- Header: slides away while you scroll down and returns as soon as you scroll up ---------- */
  function headerScroll() {
    const header = document.querySelector(".op-header,header.top");
    if (!header) return;
    let last = scrollY, ticking = false;
    addEventListener("scroll", () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const y = scrollY, open = header.querySelector("details[open],[aria-expanded=true]");
        if (!open && y > 160 && y > last + 4) header.classList.add("ds-hide");
        else if (y < last - 4 || y < 160) header.classList.remove("ds-hide");
        last = y;
      });
    }, {passive: true});
    header.addEventListener("focusin", () => header.classList.remove("ds-hide"));
  }

  /* ---------- Workspace dashboard: an opening scene, and résumé papers that turn over in 3D ---------- */
  function dashboard() {
    const panel = document.querySelector("main.workspace > .feature");
    const grid = document.querySelector("main.workspace .tool-grid");
    if (!panel || !grid) return;
    grid.classList.add("op-gsap");
    const title = panel.querySelector("h1");
    const words = window.SplitText && title ? new window.SplitText(title, {type: "words", aria: "auto"}).words : [];
    const paper = () => panel.querySelector(".stage .paper:not([hidden])");
    const tl = gsap.timeline({defaults: {ease: "expo.out"}, onComplete: () => words.length && title && gsap.set(title, {clearProps: "all"})});
    tl.from(panel, {clipPath: "inset(6% 4% 6% 4% round 24px)", scale: 0.97, duration: 1.1, clearProps: "clipPath,transform"})
      .from(words, {yPercent: 100, opacity: 0, duration: 0.9, stagger: 0.045}, 0.15)
      .from(paper(), {rotationY: -38, rotationX: 10, z: -220, opacity: 0, transformPerspective: 1000, duration: 1.3, clearProps: "transform,opacity"}, 0.2)
      .from(grid.children, {y: 46, scale: 0.94, opacity: 0, duration: 0.9, stagger: {each: 0.07, from: "start"}, clearProps: "transform,opacity"}, 0.35);
    // Switching Review / Tailor / Write turns the paper over.
    new MutationObserver(records => {
      for (const r of records) {
        if (r.target.hidden || !r.target.matches(".paper")) continue;
        gsap.fromTo(r.target, {rotationY: 75, x: 40, opacity: 0, transformPerspective: 1000},
          {rotationY: 0, x: 0, opacity: 1, duration: 0.8, ease: "expo.out", clearProps: "transform,opacity", overwrite: "auto"});
      }
    }).observe(panel, {subtree: true, attributes: true, attributeFilter: ["hidden"]});
    // The paper leans toward the pointer.
    const stage = panel.querySelector(".stage");
    if (fine && stage) {
      stage.addEventListener("pointermove", e => {
        const r = stage.getBoundingClientRect(), p = paper();
        if (!p) return;
        gsap.to(p, {rotationY: ((e.clientX - r.left) / r.width - 0.5) * 18, rotationX: -((e.clientY - r.top) / r.height - 0.5) * 14,
          transformPerspective: 1000, duration: 0.6, ease: "power3.out", overwrite: "auto"});
      }, {passive: true});
      stage.addEventListener("pointerleave", () => { const p = paper(); if (p) gsap.to(p, {rotationY: 0, rotationX: 0, duration: 0.8, ease: "power3.out"}); });
    }
  }

  /* ---------- App pages: an opening scene. The title builds word by word, the intro follows, and
     the page's panels rise into place in 3D. Panels holding an editor or preview are left alone. ---------- */
  function pageScene() {
    const main = document.querySelector("main") || document.body;
    const title = main.querySelector("h1");
    const tl = gsap.timeline({defaults: {ease: "expo.out"}});
    if (title && !quiet(title) && title.textContent.trim().length > 2 && window.SplitText) {
      const split = new window.SplitText(title, {type: "words", aria: "auto"});
      tl.from(split.words, {yPercent: 90, opacity: 0, rotationX: -50, transformPerspective: 600, transformOrigin: "50% 100%",
        duration: 0.9, stagger: 0.05, onComplete: () => split.revert()}, 0);
      const intro = [];
      for (let n = title.nextElementSibling; n && intro.length < 3; n = n.nextElementSibling) if (n.matches("p,.lead,.sub,.intro,small")) intro.push(n);
      if (intro.length) tl.from(intro, {y: 16, opacity: 0, duration: 0.8, stagger: 0.06, clearProps: "transform,opacity"}, 0.2);
    }
    const holder = title?.closest("main > *") || null;
    const EDITING = "[contenteditable],.preview-pane,.preview-scroll,.paper,.sheet,.doc,textarea,dialog";
    const panels = [...main.children].filter(el => el !== holder && !el.hidden && el.offsetHeight > 40 && !quiet(el) &&
      !el.querySelector(EDITING) && el.getBoundingClientRect().top < innerHeight && !el.matches("script,style,dialog,[role=status],[role=alert]")).slice(0, 6);
    if (panels.length) tl.from(panels, {y: 34, rotationX: 9, z: -60, opacity: 0, transformPerspective: 1200, transformOrigin: "50% 0%",
      duration: 0.9, stagger: 0.08, clearProps: "transform,opacity"}, 0.15);
  }

  /* ---------- GSAP scenes (landing page): the page is built as a sequence of scroll-driven scenes.
     Desktop only (gsap.matchMedia); on narrow screens every section is a plain, readable block. ---------- */
  function scenes() {
    const ST = window.ScrollTrigger;
    if (!ST || !gsap.matchMedia) return;
    const HEAD = 78; // the sticky header
    // Marquee band: loops on its own and speeds up (or reverses) with the scroll.
    const track = document.querySelector(".ds-marquee-track");
    if (track) {
      const loop = gsap.to(track, {xPercent: -50, duration: 28, ease: "none", repeat: -1});
      let boost = gsap.to({}, {});
      ST.create({trigger: track.parentElement, start: "top bottom", end: "bottom top", onUpdate: self => {
        const v = gsap.utils.clamp(-6, 6, self.getVelocity() / 300);
        boost.kill();
        boost = gsap.timeline().to(loop, {timeScale: v || 1, duration: 0.15}).to(loop, {timeScale: self.direction < 0 ? -1 : 1, duration: 1.2, ease: "power2.out"});
      }});
    }
    // Numbers count up when they come into view.
    document.querySelectorAll("[data-ds-count]").forEach(el => {
      const target = Number(el.dataset.dsCount), n = {v: 0};
      ST.create({trigger: el, start: "top 88%", once: true, onEnter: () =>
        gsap.to(n, {v: target, duration: 1.4, ease: "expo.out", onUpdate: () => { el.textContent = String(Math.round(n.v)); }})});
    });
    // Giant footer wordmark: letters rise into place as the footer arrives.
    const mark = document.querySelector(".ds-bigmark");
    if (mark && window.SplitText) {
      const split = new window.SplitText(mark, {type: "chars"});
      gsap.from(split.chars, {yPercent: 110, opacity: 0, stagger: 0.04, ease: "none",
        scrollTrigger: {trigger: mark, start: "top bottom", end: "bottom 92%", scrub: 0.6}});
    }
    const mm = gsap.matchMedia();
    mm.add("(min-width: 900px)", () => {
      // 1. How it works: the section pins; the steps travel past the fixed visual, which the page script
      //    already updates from the steps' positions (so the visual, icon and progress line follow).
      const flow = document.querySelector("#flow .flow");
      const steps = flow?.querySelector(".flow-steps");
      let relaying = false;
      if (flow && steps) {
        flow.classList.add("op-pinned-flow");
        const travel = () => Math.max(0, steps.offsetHeight - innerHeight * 0.42);
        gsap.to(steps, {y: () => -travel(), ease: "none", scrollTrigger: {
          trigger: flow.closest("section") || flow, start: "top " + HEAD, end: () => "+=" + travel(), pin: true, scrub: 0.6, invalidateOnRefresh: true,
          onUpdate: () => { if (relaying) return; relaying = true; dispatchEvent(new Event("scroll")); relaying = false; },
        }});
        const visual = flow.querySelector(".flow-visual");
        if (visual) gsap.fromTo(visual, {scale: 0.9, rotationY: -14, transformPerspective: 1200},
          {scale: 1, rotationY: 0, ease: "none", scrollTrigger: {trigger: flow, start: "top 95%", end: "top 40%", scrub: 0.6}});
      }
      // 2. Live demos as a deck: each card pins once it is fully in view, and the next one slides over it
      //    while it sinks back.
      const deck = [...document.querySelectorAll(".op-deck > section")];
      deck.forEach((card, i) => {
        const next = deck[i + 1];
        card.style.zIndex = String(i + 1);
        if (!next) return;
        const tall = () => card.offsetHeight > innerHeight - HEAD - 24;
        ST.create({trigger: card, start: () => tall() ? "bottom bottom" : "top " + (HEAD + 16),
          endTrigger: next, end: () => "top " + (HEAD + 16), pin: true, pinSpacing: false, invalidateOnRefresh: true});
        gsap.to(card, {scale: 0.92, opacity: 0.35, filter: "blur(2px)", transformOrigin: "50% 0%", ease: "none",
          scrollTrigger: {trigger: next, start: "top bottom", end: "top " + (HEAD + 16), scrub: true}});
      });
      // 3. Workspace tools: the section pins and the cards scroll past sideways.
      const hs = document.querySelector(".op-hscroll");
      const track = hs?.querySelector(".features");
      if (hs && track) {
        hs.classList.add("op-h-on");
        const distance = () => Math.max(0, track.scrollWidth - track.clientWidth);
        gsap.to(track, {x: () => -distance(), ease: "none", scrollTrigger: {
          trigger: hs, start: "top " + HEAD, end: () => "+=" + distance(), pin: true, scrub: 0.7, invalidateOnRefresh: true}});
        gsap.from(track.children, {rotationY: 28, z: -120, opacity: 0.3, transformPerspective: 1100, stagger: 0.12, ease: "none",
          scrollTrigger: {trigger: hs, start: "top 90%", end: "top " + HEAD, scrub: 0.6}});
      }
      return () => {
        document.querySelector(".op-pinned-flow")?.classList.remove("op-pinned-flow");
        document.querySelector(".op-h-on")?.classList.remove("op-h-on");
        deck.forEach(c => { c.style.zIndex = ""; });
      };
    });
    rail();
    // Pins change the page height: measure again once fonts and images have settled.
    addEventListener("load", () => ST.refresh(), {once: true});
    document.fonts?.ready.then(() => ST.refresh());
  }

  /* ---------- Section rail: a dot per section, the current one grows; click to jump ---------- */
  function rail() {
    const sections = [...document.querySelectorAll("main section[id][aria-labelledby], main section[aria-labelledby][id]")]
      .filter(s => s.offsetParent && document.getElementById(s.getAttribute("aria-labelledby")));
    if (sections.length < 4 || !window.ScrollTrigger) return;
    const nav = document.createElement("nav");
    nav.className = "op-rail"; nav.setAttribute("aria-label", "Sections on this page");
    const links = sections.map(sec => {
      const a = document.createElement("a");
      a.href = "#" + sec.id;
      const label = document.getElementById(sec.getAttribute("aria-labelledby")).textContent.trim();
      a.setAttribute("aria-label", label);
      a.innerHTML = "<span></span><b>" + label.replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"})[c]) + "</b>";
      nav.append(a);
      return a;
    });
    document.body.append(nav);
    sections.forEach((sec, i) => window.ScrollTrigger.create({trigger: sec, start: "top 50%", end: "bottom 50%",
      onToggle: self => { if (self.isActive) links.forEach((l, j) => l.toggleAttribute("aria-current", j === i)); }}));
    document.querySelectorAll(".site-footer,.final").forEach(dark => window.ScrollTrigger.create({trigger: dark, start: "top 55%", end: "bottom 45%",
      onToggle: self => nav.classList.toggle("on-dark", self.isActive)}));
    gsap.fromTo(nav, {autoAlpha: 0, x: 20}, {autoAlpha: 1, x: 0, ease: "none",
      scrollTrigger: {trigger: sections[0], start: "top 80%", end: "top 40%", scrub: true}});
  }

  /* ---------- 3D scroll (showcase pages): each section's stage tilts up into place as it scrolls in,
     and the hero card wall sinks back as you leave it. Scrubbed by ScrollTrigger, so it follows the scroll exactly. ---------- */
  function depthScroll() {
    const ST = window.ScrollTrigger;
    if (!ST) return;
    const reel = document.querySelector(".reel");
    if (reel) {
      const view = reel.querySelector(".reel-viewport"), copy = reel.querySelector(".reel-copy");
      const leave = {trigger: reel, start: "top top", end: "bottom top", scrub: 0.6};
      if (view) gsap.fromTo(view, {rotationX: 0, scale: 1, opacity: 1}, {rotationX: 22, scale: 0.78, opacity: 0.15, yPercent: 8,
        transformPerspective: 1400, transformOrigin: "50% 0%", ease: "none", scrollTrigger: leave});
      if (copy) gsap.fromTo(copy, {y: 0, opacity: 1}, {y: -120, opacity: 0, ease: "none", scrollTrigger: {...leave, end: "60% top"}});
    }
    const STAGES = "main :is(.console,.board,.tool-guide,.markets,.plans,.pricing-grid,.next-steps,.launch-grid,.track-grid), .final";
    const stages = [...new Set(document.querySelectorAll(STAGES))].filter(el => !quiet(el) && el.offsetParent && el.offsetHeight > 80);
    const top = stages.filter(el => !stages.some(o => o !== el && o.contains(el)));
    for (const el of top) {
      el.setAttribute("data-op-depth", "");
      el.removeAttribute("data-op-parallax");
      gsap.fromTo(el,
        {rotationX: 18, z: -180, y: 70, opacity: 0.2, transformPerspective: 1400, transformOrigin: "50% 0%"},
        {rotationX: 0, z: 0, y: 0, opacity: 1, ease: "none", immediateRender: true,
          scrollTrigger: {trigger: el, start: "top 100%", end: "top 45%", scrub: 0.8}});
    }
  }

  /* ---------- 3D tilt (react-bits TiltedCard): cards lean toward the pointer, with a lift ---------- */
  function tilt() {
    const SELECTOR = ".feature,.plan,.tool,.tool-card,.tile,.market,.choice,.job,.result,.op-card,.morph-card,.step,[data-op-tilt]";
    const bound = new WeakSet();
    const bind = card => {
      if (bound.has(card) || quiet(card) || card.closest("[data-op-flip],dialog,form,.op-header,header") || card.offsetWidth < 140 || card.offsetWidth > 720) return;
      bound.add(card);
      card.classList.add("op-tilt");
      const max = card.offsetWidth > 420 ? 5 : 9;
      const rx = gsap.quickTo(card, "rotationX", {duration: 0.5, ease: "power3.out"});
      const ry = gsap.quickTo(card, "rotationY", {duration: 0.5, ease: "power3.out"});
      const lift = gsap.quickTo(card, "z", {duration: 0.5, ease: "power3.out"});
      gsap.set(card, {transformPerspective: 900});
      card.addEventListener("pointermove", e => {
        const r = card.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
        ry(px * max * 2); rx(-py * max * 2); lift(24);
      }, {passive: true});
      card.addEventListener("pointerleave", () => { rx(0); ry(0); lift(0); });
    };
    const scan = root => root.querySelectorAll?.(SELECTOR).forEach(bind);
    scan(document);
    // Results that arrive later (job search, tool output) get the same treatment.
    let queued = false;
    new MutationObserver(() => { if (queued) return; queued = true; setTimeout(() => { queued = false; scan(document.querySelector("main") || document); }, 300); })
      .observe(document.querySelector("main") || document.body, {subtree: true, childList: true});
  }

  /* ---------- ScrollTrigger: sections drift at their own pace as you scroll (showcase pages) ---------- */
  function scrubs() {
    const ST = window.ScrollTrigger;
    if (!ST) return;
    document.querySelectorAll("[data-op-parallax]").forEach(el => {
      const depth = Number(el.dataset.opParallax) || 40;
      gsap.fromTo(el, {y: depth}, {y: -depth, ease: "none", scrollTrigger: {trigger: el, start: "top bottom", end: "bottom top", scrub: 0.6}});
    });
    // Section headings track in from the side and the eyebrow line grows, tied to scroll.
    document.querySelectorAll("main .block-head").forEach(head => {
      const eyebrow = head.querySelector(".eyebrow");
      if (!eyebrow) return;
      gsap.fromTo(eyebrow, {letterSpacing: "0.32em", opacity: 0.35}, {letterSpacing: "0.08em", opacity: 1, ease: "none",
        scrollTrigger: {trigger: head, start: "top 95%", end: "top 55%", scrub: 0.5}});
    });
  }

  /* ---------- Lenis smooth scrolling (showcase pages only) ---------- */
  function smoothScroll() {
    if (!window.Lenis) return null;
    const lenis = new window.Lenis({
      lerp: 0.1, smoothWheel: true, allowNestedScroll: true, anchors: {offset: -80},
      prevent: node => node.closest?.("dialog,[data-lenis-prevent],textarea,select,.op-user") != null,
    });
    window.opLenis = lenis;
    if (window.ScrollTrigger) lenis.on("scroll", window.ScrollTrigger.update);
    gsap.ticker.add(time => lenis.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);
    // Pause smooth scrolling while a modal dialog is open, so the dialog's own content scrolls.
    const sync = () => document.querySelector("dialog[open]:modal") ? lenis.stop() : lenis.start();
    new MutationObserver(sync).observe(document.body, {subtree: true, attributes: true, attributeFilter: ["open"]});
    return lenis;
  }

  /* ---------- Headings: words rise out of a mask (react-bits SplitText) ---------- */
  function splitHeadings(nodes) {
    if (!nodes.length) return;
    if (!window.SplitText) return show(nodes);
    let done = false;
    const run = () => {
      if (done) return; done = true;
      nodes.forEach((node, n) => {
        const split = new window.SplitText(node, {type: "words,lines", linesClass: "op-split-mask", aria: "auto"});
        node.style.visibility = "visible";
        gsap.from(split.words, {
          yPercent: 115, opacity: 0, rotate: 2, duration: 1.05, ease: "expo.out", stagger: 0.055, delay: 0.1 + n * 0.08,
          onComplete: () => split.revert(),
        });
      });
    };
    if (document.fonts?.ready) document.fonts.ready.then(run, run); else run();
    setTimeout(run, 900);
  }

  /* ---------- Scroll reveals for showcase pages ---------- */
  function scrollReveals() {
    // The landing page reveals .reveal blocks with its own CSS; GSAP takes those over here.
    document.querySelectorAll(".reveal").forEach(el => { el.classList.add("in"); el.style.transition = "none"; });
    const marked = [...document.querySelectorAll(".reveal")].filter(el => !el.closest("[data-op-depth]"));
    const auto = [...document.querySelectorAll("main :is(section,article,.card,.feature,.plan,.tool,figure)")]
      .filter(el => !el.closest(".reveal,[data-op-static],[data-op-depth],dialog,form,.console") && !el.querySelector("[data-op-depth]") && !marked.includes(el));
    const pool = new Set([...marked, ...auto]);
    const nested = el => { for (let p = el.parentElement; p; p = p.parentElement) if (pool.has(p)) return true; return false; };
    const targets = [...pool].filter(el => !nested(el) && el.offsetParent && el.getBoundingClientRect().top > innerHeight * 0.92);
    if (!targets.length) return;
    gsap.set(targets, {autoAlpha: 0, y: 42});
    const waiting = new Set(targets);
    let queue = [], flushing = 0;
    const flush = () => {
      flushing = 0;
      gsap.to(queue, {autoAlpha: 1, y: 0, duration: 1, ease: "expo.out", stagger: 0.09, overwrite: true, clearProps: "transform,opacity,visibility"});
      queue = [];
    };
    const enter = el => {
      if (!waiting.delete(el)) return;
      io.unobserve(el);
      queue.push(el);
      if (!flushing) flushing = setTimeout(flush, 30);
    };
    const io = new IntersectionObserver(entries => entries.forEach(e => e.isIntersecting && enter(e.target)), {rootMargin: "0px 0px -8% 0px"});
    targets.forEach(el => io.observe(el));
    // Failsafe: anything already scrolled past (a jump to an anchor, a throttled tab) is shown at once.
    const sweep = () => {
      for (const el of waiting) if (el.getBoundingClientRect().top < innerHeight) {
        waiting.delete(el); io.unobserve(el); gsap.set(el, {clearProps: "transform,opacity,visibility"});
      }
      if (!waiting.size) removeEventListener("scroll", onScroll);
    };
    let sweepTimer = 0;
    const onScroll = () => { clearTimeout(sweepTimer); sweepTimer = setTimeout(sweep, 400); };
    addEventListener("scroll", onScroll, {passive: true});
  }

  /* ---------- Section headings sharpen from a blur (react-bits BlurText) ---------- */
  function blurHeadings() {
    if (!window.SplitText) return;
    // Words are split only when the heading comes into view, so nothing is ever left hidden or blurred.
    const io = new IntersectionObserver(entries => entries.forEach(e => {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      const split = new window.SplitText(e.target, {type: "words", aria: "auto"});
      gsap.from(split.words, {
        filter: "blur(10px)", opacity: 0, y: 14, duration: 0.9, ease: "power3.out", stagger: 0.045, delay: 0.1,
        onComplete: () => split.revert(),
      });
    }), {rootMargin: "0px 0px -10% 0px"});
    document.querySelectorAll("main h2:not([data-op-split])").forEach(h => {
      if (!h.offsetParent || h.getBoundingClientRect().top < innerHeight || h.closest("dialog,form")) return;
      io.observe(h);
    });
  }

  /* ---------- Spotlight cards (react-bits SpotlightCard) ---------- */
  function spotlight() {
    if (!fine) return;
    const selector = ".feature,.market,.plan,.tool-card,.tile,.op-card,.choice,.card:not(.dragging)";
    const cards = [...document.querySelectorAll(selector)].filter(el =>
      !el.closest(".doc,.paper,.sheet,dialog") && el.offsetWidth > 120 && getComputedStyle(el, "::after").content === "none");
    for (const card of cards) {
      const style = getComputedStyle(card);
      if (style.position === "static") card.style.position = "relative";
      card.classList.add("op-spot");
      const bg = style.backgroundColor.match(/[\d.]+/g);
      if (bg && (bg[3] ?? 1) > 0 && (+bg[0] + +bg[1] + +bg[2]) / 3 < 90) card.classList.add("op-on-dark");
    }
    document.addEventListener("pointermove", e => {
      const card = e.target.closest?.(".op-spot");
      if (!card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty("--op-x", (e.clientX - r.left) + "px");
      card.style.setProperty("--op-y", (e.clientY - r.top) + "px");
    }, {passive: true});
  }

  /* ---------- Magnetic buttons (react-bits Magnet) ---------- */
  function magnets() {
    const els = [...document.querySelectorAll(showcase ? ".cta:not(.magnetic),[data-op-magnet]" : "[data-op-magnet]")]
      .filter(el => !el.closest("dialog,form"));
    for (const el of els) {
      el.style.transitionProperty = "background-color,border-color,color,box-shadow,opacity";
      const x = gsap.quickTo(el, "x", {duration: 0.6, ease: "elastic.out(1,0.45)"});
      const y = gsap.quickTo(el, "y", {duration: 0.6, ease: "elastic.out(1,0.45)"});
      el.addEventListener("pointermove", e => {
        const r = el.getBoundingClientRect();
        x((e.clientX - r.left - r.width / 2) * 0.22);
        y((e.clientY - r.top - r.height / 2) * 0.32);
      });
      el.addEventListener("pointerleave", () => { x(0); y(0); });
    }
  }

  /* ---------- Moving grid behind the hero (react-bits Squares) ---------- */
  function field() {
    const host = document.querySelector("[data-op-field]");
    if (!host) return;
    const canvas = document.createElement("canvas");
    canvas.className = "op-field"; canvas.setAttribute("aria-hidden", "true");
    canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none;display:block";
    if (getComputedStyle(host).position === "static") host.style.position = "relative";
    host.prepend(canvas);
    const ctx = canvas.getContext("2d");
    const size = 46, speed = 0.16;
    let w = 0, h = 0, offset = 0, hover = null, visible = true, raf = 0;
    const resize = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const nw = Math.round(host.clientWidth), nh = Math.min(Math.round(host.clientHeight), 4000);
      if (nw === w && nh === h) return;
      w = nw; h = nh;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const cell = (px, py) => [Math.floor((px - offset) / size), Math.floor((py - offset) / size)];
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      offset = (offset + speed) % size;
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(0,0,0,0.07)";
      for (let x = offset - size, i = -1; x < w + size; x += size, i++) for (let y = offset - size, j = -1; y < h + size; y += size, j++) {
        if (hover && hover[0] === i && hover[1] === j) { ctx.fillStyle = "rgba(0,0,0,0.05)"; ctx.fillRect(x, y, size, size); }
        ctx.strokeRect(x + 0.5, y + 0.5, size, size);
      }
      raf = visible && !document.hidden ? requestAnimationFrame(draw) : 0;
    };
    resize();
    new ResizeObserver(() => requestAnimationFrame(resize)).observe(host);
    host.addEventListener("pointermove", e => { const r = host.getBoundingClientRect(); hover = cell(e.clientX - r.left, e.clientY - r.top); }, {passive: true});
    host.addEventListener("pointerleave", () => { hover = null; });
    const wake = () => { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(draw); };
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); }).observe(host);
    document.addEventListener("visibilitychange", wake);
    gsap.from(canvas, {opacity: 0, duration: 1.6, ease: "power2.out"});
    wake();
  }

  /* ---------- Click sparks (react-bits ClickSpark) ---------- */
  function sparks() {
    let canvas, ctx, list = [], raf = 0;
    const draw = now => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      if (canvas.width !== Math.round(innerWidth * dpr) || canvas.height !== Math.round(innerHeight * dpr)) {
        canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      list = list.filter(s => now - s.t < 420);
      for (const s of list) {
        const p = Math.max(0, (now - s.t) / 420), ease = p * (2 - p), dist = ease * 22, len = 9 * (1 - ease);
        ctx.strokeStyle = s.dark ? `rgba(255,255,255,${1 - p})` : `rgba(10,10,10,${1 - p})`;
        ctx.lineWidth = 1.6;
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI * 2 * i) / 8;
          ctx.beginPath();
          ctx.moveTo(s.x + dist * Math.cos(a), s.y + dist * Math.sin(a));
          ctx.lineTo(s.x + (dist + len) * Math.cos(a), s.y + (dist + len) * Math.sin(a));
          ctx.stroke();
        }
      }
      raf = list.length ? requestAnimationFrame(draw) : 0;
    };
    document.addEventListener("pointerdown", e => {
      if (e.button !== 0 || e.target.closest?.("input,textarea,select,[contenteditable],.doc,.paper,.sheet,canvas")) return;
      if (!canvas) {
        canvas = document.createElement("canvas"); canvas.className = "op-sparks"; canvas.setAttribute("aria-hidden", "true");
        canvas.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2147482999";
        document.body.append(canvas); ctx = canvas.getContext("2d");
      }
      let dark = false;
      for (let n = e.target; n && n.nodeType === 1; n = n.parentElement) {
        const bg = getComputedStyle(n).backgroundColor.match(/[\d.]+/g);
        if (bg && (bg[3] ?? 1) > 0) { dark = (+bg[0] + +bg[1] + +bg[2]) / 3 < 110; break; }
      }
      list.push({x: e.clientX, y: e.clientY, t: performance.now(), dark});
      if (!raf) raf = requestAnimationFrame(draw);
    }, {passive: true});
  }

  /* ---------- Route bar while the next page loads ---------- */
  function routeBar() {
    const bar = document.createElement("div");
    bar.className = "op-route"; bar.setAttribute("aria-hidden", "true");
    document.body.append(bar);
    document.addEventListener("click", e => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest?.("a[href]");
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search)) return;
      bar.classList.remove("on"); void bar.offsetWidth; bar.classList.add("on");
    });
    addEventListener("pageshow", () => bar.classList.remove("on"));
  }
})();
