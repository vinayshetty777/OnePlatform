// Homepage reel hero: the loader and the hero are one 3D scene (CSS 3D transforms, no WebGL).
// 16 sample résumé cards sit on the inside of a cylinder. Two values drive the entrance:
//   formation 0→1  the loader deals the cards out of a stack at the front onto the ring (2.6 s, linear);
//   expansion 0→1  the ring grows from a small tilted ring into a wall around the viewer (1.9 s), once the
//                  cards are dealt and the page's real assets have loaded, whichever is later.
// After the entrance the ring spins slowly; drag, swipe and the mouse wheel move a target angle that the
// visible angle follows on a spring. Pose maths lives in reel-pose.mjs (unit-tested).
import {COUNT, slotAngle, sceneAt, reelPose, normalizeAngle} from "./reel-pose.js";
import {SAMPLES, sampleMarkup, sampleLabel} from "./reel-samples.js";

const FORMATION_MS = 2600;
const EXPANSION_MS = 1900;
const AUTO_SPIN = 4.5;           // degrees per second
const DRAG_DEG_PER_PX = 0.085;
const WHEEL_DEG_PER_PX = 0.035;
const SPRING = 70, DAMPING = 2 * Math.sqrt(70) * 0.9;
const SEEN_KEY = "op-reel-seen";

const stage = document.getElementById("reel");
if (stage) start(stage);

function start(stage) {
  const root = document.documentElement;
  const viewport = stage.querySelector(".reel-viewport");
  const ring = stage.querySelector(".reel-ring");
  const loader = document.getElementById("reel-loader");
  const reduce = document.documentElement.classList.contains("op-still");
  let seen = false;
  try { seen = sessionStorage.getItem(SEEN_KEY) === "1"; } catch { /* storage blocked */ }
  // ?intro replays the entrance (also with reduced motion), for reviewing it.
  const forced = new URLSearchParams(location.search).has("intro");
  const entrance = Boolean(loader) && (forced || (!reduce && !seen && !navigator.webdriver));
  if (forced) root.classList.add("reel-forced");
  const easeExpand = cubicBezier(0.5, 0, 0.15, 1);

  /* ---------- Cards ---------- */
  let nextSample = 0;
  const cards = Array.from({length: COUNT}, (_, slot) => {
    const el = document.createElement("a");
    el.className = "reel-card";
    el.href = "/register?next=%2Fresume-builder";
    el.draggable = false;
    el.innerHTML = '<div class="reel-face"></div><div class="reel-back" aria-hidden="true"><span>One Platform</span></div>';
    ring.append(el);
    const card = {el, face: el.firstChild, slot, rest: slotAngle(slot), transform: "", opacity: "", hidden: null, live: false, flipped: false};
    fill(card);
    return card;
  });
  function fill(card) {
    const sample = SAMPLES[nextSample++ % SAMPLES.length];
    card.face.innerHTML = sampleMarkup(sample);
    card.el.setAttribute("aria-label", sampleLabel(sample));
  }

  /* ---------- State ---------- */
  let formation = entrance ? 0 : 1, expansion = entrance ? 0 : 1;
  let spin = 0, target = 0, velocity = 0;
  let formationStart = 0, expansionStart = 0, expansionFrom = 0, expansionMs = EXPANSION_MS;
  let assetsReady = !entrance, finished = !entrance, frameNo = 0, last = 0, raf = 0;
  let visible = true, pointer = null, hovered = null;
  const shared = {};

  if (entrance) beginEntrance(); else { loader?.remove(); root.classList.add("reel-done"); }

  /* ---------- Frame loop ---------- */
  function frame(now) {
    raf = 0;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0);
    last = now;
    if (entrance && !finished) advanceEntrance(now);
    if (formation >= 1 && !reduce) target += AUTO_SPIN * dt;
    velocity += ((target - spin) * SPRING - velocity * DAMPING) * dt;
    spin += velocity * dt;
    if (reduce) spin = target;
    render();
    if (++frameNo % 3 === 0) hoverTest();
    schedule();
  }
  function schedule() { if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame); }

  function render() {
    const scene = sceneAt(expansion);
    // Shared ring values go on the ring as CSS variables, written only when they change.
    setVar(viewport, "--reel-perspective", scene.perspective.toFixed(1) + "px");
    setVar(ring, "--reel-tilt", scene.tilt.toFixed(3) + "deg");
    setVar(ring, "--reel-roll", scene.roll.toFixed(3) + "deg");
    for (const card of cards) {
      // During the deal the cards use their resting angles, so no card can jump across the seam mid-deal.
      const angle = normalizeAngle(card.rest + (formation >= 1 ? spin : 0));
      const pose = reelPose(angle, formation, scene);
      const hide = pose.behindCamera || pose.appear <= 0.001;
      if (hide !== card.hidden) { card.el.style.visibility = hide ? "hidden" : ""; card.hidden = hide; }
      if (hide) continue;
      const t = `translate3d(${pose.x.toFixed(2)}px,${pose.y}px,${pose.z.toFixed(2)}px) rotateY(${pose.yaw.toFixed(3)}deg) scale(${pose.scale.toFixed(4)})`;
      if (t !== card.transform) { card.el.style.transform = t; card.transform = t; }
      const o = pose.appear >= 1 ? "" : pose.appear.toFixed(3);
      if (o !== card.opacity) { card.el.style.opacity = o; card.opacity = o; }
      // Cards turning their back to the camera get the next sample, so the wall keeps changing.
      const back = Math.abs(angle) > 120;
      if (back && !card.flipped && formation >= 1) fill(card);
      card.flipped = back;
      // Only cards facing the camera run their live preview animation.
      const live = Math.abs(angle) < 70;
      if (live !== card.live) { card.el.classList.toggle("is-live", live); card.live = live; }
    }
  }
  function setVar(el, name, value) {
    const key = name + (el === viewport ? "v" : "r");
    if (shared[key] !== value) { el.style.setProperty(name, value); shared[key] = value; }
  }

  /* ---------- Hover: hit-test every third frame (moving 3D cards do not fire pointer events) ---------- */
  function hoverTest() {
    if (!pointer || formation < 1) return setHover(null);
    const el = document.elementFromPoint(pointer.x, pointer.y)?.closest?.(".reel-card");
    setHover(el && stage.contains(el) ? el : null);
  }
  function setHover(el) {
    if (el === hovered) return;
    hovered?.classList.remove("is-hover");
    el?.classList.add("is-hover");
    hovered = el;
  }

  /* ---------- Drag, swipe and wheel ---------- */
  let drag = null, suppressClick = false;
  stage.addEventListener("pointerdown", e => {
    if (!finished || e.button !== 0 || e.target.closest(".reel-copy,button,input")) return;
    drag = {id: e.pointerId, x: e.clientX, moved: 0, lastX: e.clientX, lastT: performance.now(), v: 0};
  });
  stage.addEventListener("pointermove", e => {
    pointer = {x: e.clientX, y: e.clientY};
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.lastX, now = performance.now();
    drag.moved += Math.abs(dx);
    if (drag.moved > 6 && !stage.hasPointerCapture(e.pointerId)) { stage.setPointerCapture(e.pointerId); stage.classList.add("is-dragging"); }
    target -= dx * DRAG_DEG_PER_PX;
    drag.v = dx / Math.max(1, now - drag.lastT);
    drag.lastX = e.clientX; drag.lastT = now;
    schedule();
  });
  const endDrag = e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.moved > 6) { suppressClick = true; target -= drag.v * 240 * DRAG_DEG_PER_PX; }
    stage.classList.remove("is-dragging");
    drag = null;
  };
  stage.addEventListener("pointerup", endDrag);
  stage.addEventListener("pointercancel", endDrag);
  stage.addEventListener("pointerleave", () => { pointer = null; });
  // A drag must not open the card it started on.
  stage.addEventListener("click", e => { if (suppressClick) { e.preventDefault(); e.stopPropagation(); suppressClick = false; } }, true);
  // The wheel spins the ring while the page keeps scrolling normally.
  stage.addEventListener("wheel", e => { if (finished) { target += (e.deltaY + e.deltaX) * WHEEL_DEG_PER_PX; schedule(); } }, {passive: true});

  // Keyboard users: a focused card turns to face the viewer.
  stage.addEventListener("focusin", e => {
    const card = cards.find(c => c.el === e.target);
    if (!card || !finished) return;
    target += -normalizeAngle(card.rest + spin);
    schedule();
  });

  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; schedule(); }).observe(stage);
  document.addEventListener("visibilitychange", () => { last = 0; schedule(); });
  window.opReel = {
    // For checking poses by hand in the browser console.
    seek(f, x) { formation = f; expansion = x; finished = true; render(); },
  };
  schedule();

  /* ---------- Entrance ---------- */
  function beginEntrance() {
    root.classList.add("reel-entering");
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    scrollTo(0, 0);
    window.opLenis?.stop();
    formationStart = performance.now();
    const counter = loader.querySelector(".reel-count");
    const caption = loader.querySelector(".reel-caption");
    matchBrand();
    rollingCounter(counter);
    scramble(caption, caption.dataset.text, 1400);
    trackAssets(progress => counter.set(progress), () => { assetsReady = true; scramble(caption, "Ready", 900); });
    loader.querySelector(".reel-skip").addEventListener("click", () => finish(true));
    addEventListener("keydown", onKey);
    // Wheel and touch scrolling stay off while the entrance plays.
    addEventListener("wheel", blockScroll, {passive: false});
    addEventListener("touchmove", blockScroll, {passive: false});
  }
  function onKey(e) { if (e.key === "Escape" || e.key === "Tab") finish(true); }
  function blockScroll(e) { if (!finished) e.preventDefault(); }

  let lenisStopped = false;
  function advanceEntrance(now) {
    // motion.js may create the smooth scroller after this module starts; keep it paused during the entrance.
    if (!lenisStopped && window.opLenis) { window.opLenis.stop(); lenisStopped = true; }
    formation = Math.min(1, (now - formationStart) / FORMATION_MS);
    if (formation >= 1 && assetsReady && !expansionStart) {
      expansionStart = now;
      handoff(false);
    }
    if (expansionStart) {
      const p = Math.min(1, (now - expansionStart) / expansionMs);
      expansion = expansionFrom + (1 - expansionFrom) * easeExpand(p);
      if (p >= 1) finish(false);
    }
  }

  function handoff(fast) {
    root.classList.add("reel-handoff");
    if (fast) root.classList.add("reel-fast");
    flyBrand(fast ? 450 : 1100);
  }

  // Ends the entrance: at its natural end, or early from Escape, Tab or the Skip button.
  function finish(early) {
    if (finished) return;
    if (early) {
      if (!expansionStart) handoff(true);
      formation = 1;
      expansionFrom = expansion;
      expansionStart = performance.now();
      expansionMs = 450;
      root.classList.add("reel-fast");
      assetsReady = true;
      // Let the short expansion finish, then clean up.
      setTimeout(() => finish(false), 470);
      removeEventListener("keydown", onKey);
      return;
    }
    finished = true;
    formation = 1; expansion = 1;
    root.classList.remove("reel-entering");
    root.classList.add("reel-done");
    removeEventListener("keydown", onKey);
    removeEventListener("wheel", blockScroll);
    removeEventListener("touchmove", blockScroll);
    window.opLenis?.start();
    try { sessionStorage.setItem(SEEN_KEY, "1"); } catch { /* storage blocked */ }
    setTimeout(() => loader?.remove(), 600);
  }

  // The loader's brand word uses the header wordmark's typeface, so flying into it is a pure move and scale.
  function matchBrand() {
    const word = loader.querySelector(".reel-brand");
    const goal = document.querySelector("header.top .brand .op-wordmark > span");
    if (!word || !goal) return;
    const style = getComputedStyle(goal);
    word.style.fontFamily = style.fontFamily;
    word.style.fontWeight = style.fontWeight;
    word.style.fontStyle = style.fontStyle;
    const spacing = parseFloat(style.letterSpacing), size = parseFloat(style.fontSize);
    word.style.letterSpacing = Number.isFinite(spacing) && size ? (spacing / size).toFixed(4) + "em" : "normal";
  }

  // The loader's brand word flies into the header wordmark's exact place and size.
  function flyBrand(ms) {
    const word = loader?.querySelector(".reel-brand");
    const goal = document.querySelector("header.top .brand .op-wordmark > span");
    if (!word || !goal) return;
    const a = word.getBoundingClientRect(), b = goal.getBoundingClientRect();
    const scale = b.height / a.height;
    word.animate([{transform: "none"}, {transform: `translate(${b.left - a.left}px,${b.top - a.top}px) scale(${scale})`}],
      {duration: ms, easing: "cubic-bezier(.5,0,.15,1)", fill: "forwards"});
  }
}

/* ---------- Loader parts ---------- */

// Counter with one rolling column per digit (000 to 100).
function rollingCounter(host) {
  host.innerHTML = [0, 1, 2].map(() => '<span class="reel-col"><span>' +
    "0123456789".split("").map(d => `<i>${d}</i>`).join("") + "</span></span>").join("") + '<span class="reel-pct">%</span>';
  const cols = [...host.querySelectorAll(".reel-col > span")];
  let shown = -1;
  host.set = progress => {
    const value = Math.max(shown, Math.round(Math.min(1, progress) * 100));
    if (value === shown) return;
    shown = value;
    const digits = String(value).padStart(3, "0");
    cols.forEach((col, i) => { col.style.transform = `translateY(${-Number(digits[i]) * 10}%)`; });
    host.setAttribute("data-value", value);
  };
  host.set(0);
}

// Text scramble: letters shuffle and settle from left to right.
function scramble(el, text, ms) {
  const glyphs = "ABCDEFGHIJKLMNOPQRSTUVWXYZ#%&*+=/<>";
  const start = performance.now();
  el.setAttribute("aria-label", text);
  const step = now => {
    const p = Math.min(1, (now - start) / ms);
    const settled = Math.floor(p * text.length);
    el.textContent = [...text].map((c, i) => i < settled || c === " " ? c : glyphs[(Math.random() * glyphs.length) | 0]).join("");
    if (p < 1 && el.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Real load progress: every image on the page, the web fonts, and the window load event.
function trackAssets(onProgress, onDone) {
  const images = [...document.images];
  const total = images.length + 2;
  let loaded = 0, done = false;
  const tick = () => {
    loaded++;
    onProgress(loaded / total);
    if (loaded >= total && !done) { done = true; onDone(); }
  };
  for (const img of images) {
    if (img.complete) tick();
    else { img.addEventListener("load", tick, {once: true}); img.addEventListener("error", tick, {once: true}); }
  }
  (document.fonts?.ready ?? Promise.resolve()).then(tick, tick);
  if (document.readyState === "complete") tick(); else addEventListener("load", tick, {once: true});
  // Never wait forever on a slow third-party asset.
  setTimeout(() => { while (!done) tick(); }, 8000);
}

// CSS cubic-bezier timing function.
function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = t => ((ax * t + bx) * t + cx) * t, sy = t => ((ay * t + by) * t + cy) * t, dx = t => (3 * ax * t + 2 * bx) * t + cx;
  return x => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 8; i++) {
      const err = sx(t) - x, d = dx(t);
      if (Math.abs(err) < 1e-6 || Math.abs(d) < 1e-6) break;
      t -= err / d;
    }
    return sy(Math.min(1, Math.max(0, t)));
  };
}
