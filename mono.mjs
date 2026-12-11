// Monochrome interface: turns every colour in the interface's CSS into the grey of the same luminance,
// so text keeps the contrast it had while the whole interface reads in black, white and grey.
// Résumé and cover letter documents keep their colours: rules for document markup are left as written,
// and so are inline styles that carry a user's document colour.

const DOCUMENT_SELECTOR = /\.(?:doc|paper|sheet|tpl-[\w-]+|thumb|layout-mini|resume-portrait|ref-letter)(?![\w-])|swatch|\[data-accent/;
const DOCUMENT_STYLE = /--(?:c|accent)\s*:/;

const NAMED = {
  red: [255, 0, 0], green: [0, 128, 0], blue: [0, 0, 255], orange: [255, 165, 0], yellow: [255, 255, 0],
  purple: [128, 0, 128], teal: [0, 128, 128], navy: [0, 0, 128], crimson: [220, 20, 60], gold: [255, 215, 0],
  darkred: [139, 0, 0], darkgreen: [0, 100, 0], seagreen: [46, 139, 87], tomato: [255, 99, 71], royalblue: [65, 105, 225],
};

const toLinear = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const fromLinear = y => Math.round(255 * (y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055));
const hex2 = n => Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0");

/** The grey (0–255) that has the same relative luminance as the colour. */
export function greyLevel(r, g, b) {
  return fromLinear(0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b));
}

function greyHex(hex) {
  let h = hex.slice(1);
  if (h.length === 3 || h.length === 4) h = [...h].map(c => c + c).join("");
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  if (r === g && g === b) return hex;
  const v = hex2(greyLevel(r, g, b));
  return "#" + v + v + v + (h.length === 8 ? h.slice(6) : "");
}

function greyFunction(match, name, args) {
  const parts = args.split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3 || parts.slice(0, 3).some(p => !/^[\d.]+%?$/.test(p))) return match;
  const [r, g, b] = parts.slice(0, 3).map(p => p.endsWith("%") ? parseFloat(p) * 2.55 : parseFloat(p));
  const v = greyLevel(r, g, b);
  const alpha = parts[3];
  return alpha === undefined ? `rgb(${v} ${v} ${v})` : `rgb(${v} ${v} ${v} / ${alpha})`;
}

/** Monochrome version of one run of CSS declarations (no selectors). */
export function monoDeclarations(css) {
  return css
    .replace(/(?<!url\()#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g, greyHex)
    .replace(/\b(rgba?)\(([^()]*)\)/g, greyFunction)
    .replace(/(:\s*|\s)(red|green|blue|orange|yellow|purple|teal|navy|crimson|gold|darkred|darkgreen|seagreen|tomato|royalblue)\b(?=[\s;!,)]|$)/gi,
      (m, lead, name) => { const [r, g, b] = NAMED[name.toLowerCase()]; const v = hex2(greyLevel(r, g, b)); return lead + "#" + v + v + v; });
}

/** Monochrome version of a style sheet, leaving rules for résumé and letter documents untouched. */
export function monoCss(css) {
  let out = "", i = 0;
  while (i < css.length) {
    const open = css.indexOf("{", i);
    if (open < 0) { out += css.slice(i); break; }
    const selector = css.slice(i, open);
    let depth = 1, j = open + 1, quote = null;
    for (; j < css.length && depth; j++) {
      const c = css[j];
      if (quote) { if (c === quote && css[j - 1] !== "\\") quote = null; }
      else if (c === '"' || c === "'") quote = c;
      else if (c === "{") depth++;
      else if (c === "}") depth--;
    }
    const body = css.slice(open + 1, j - 1);
    const at = selector.trim().startsWith("@");
    if (at && /\{/.test(body) && !/^@(?:font-face|page)/.test(selector.trim())) out += selector + "{" + monoCss(body) + "}";
    else if (!at && DOCUMENT_SELECTOR.test(selector)) out += selector + "{" + body + "}";
    else out += selector + "{" + monoDeclarations(body) + "}";
    i = j;
  }
  return out;
}

/** Monochrome version of a page: its style blocks, style attributes and SVG paint attributes. */
export function monoHtml(html) {
  return html
    .replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_, a, css, b) => a + monoCss(css) + b)
    .replace(/\bstyle="([^"]*)"/g, (m, css) => DOCUMENT_STYLE.test(css) ? m : `style="${monoDeclarations(css)}"`)
    .replace(/\b(fill|stroke|stop-color|color)="(#[0-9a-fA-F]{3,8})"/g, (_, attr, value) => `${attr}="${greyHex(value)}"`);
}
