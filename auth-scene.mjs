// Sign-in and sign-up pages: a slow river of sample résumés behind the headline (GSAP).
import {SAMPLES, sampleMarkup} from "./reel-samples.js";

const cols = [...document.querySelectorAll(".auth-col")];
if (cols.length) {
  cols.forEach((col, c) => {
    const picks = SAMPLES.filter((_, i) => i % cols.length === c).slice(0, 5);
    const html = picks.map(s => `<div class="reel-face">${sampleMarkup(s)}</div>`).join("");
    col.innerHTML = html + html; // twice, so the loop is seamless
  });
  const still = document.documentElement.classList.contains("op-still");
  const start = () => {
    const gsap = window.gsap;
    if (!gsap || still) return;
    cols.forEach((col, c) => {
      const up = c % 2 === 0;
      gsap.fromTo(col, {yPercent: up ? 0 : -50}, {yPercent: up ? -50 : 0, duration: 46 + c * 9, ease: "none", repeat: -1});
    });
    gsap.from(".auth-river", {opacity: 0, scale: 1.08, duration: 1.6, ease: "expo.out"});
    gsap.from(".auth-brand,.auth-foot span", {opacity: 0, y: 12, duration: 0.9, ease: "expo.out", stagger: 0.06, delay: 0.2});
    const fields = document.querySelectorAll(".card > *, .card form > *");
    gsap.from(fields, {opacity: 0, y: 18, duration: 0.8, ease: "expo.out", stagger: 0.04, delay: 0.15, clearProps: "opacity,transform"});
  };
  if (window.gsap) start(); else addEventListener("load", start, {once: true});
}
