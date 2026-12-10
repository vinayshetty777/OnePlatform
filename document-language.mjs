// Accept document languages, including regional and script variants, without passing
// free-form instructions to the drafting model.
export function documentLanguage(value) {
  if (typeof value !== "string" || value.length>64 || !/^[a-z]{2,3}(?:-[a-z\d]{2,8})*$/i.test(value)) return "";
  try {
    const locale = new Intl.Locale(value);
    return ["und","mul","zxx","mis"].includes(value.split("-")[0].toLowerCase()) || locale.toString()!==locale.baseName ? "" : locale.baseName;
  } catch { return ""; }
}

const names = new Intl.DisplayNames(["en"], {type:"language",fallback:"none"});
export const languageName = code => names.of(code) || code;

// Used at build time only. Offer the named languages in CLDR and common variants.
export function languageChoices() {
  const choices = new Map();
  for (const length of [2,3]) {
    for (let i=0; i<26**length; i++) {
      let n=i, code="";
      for (let j=0; j<length; j++) { code=String.fromCharCode(97+n%26)+code; n=Math.floor(n/26); }
      if (names.of(code) && documentLanguage(code)===code) choices.set(code,names.of(code));
    }
  }
  for (const code of ["zh-Hans","zh-Hant","pt-BR","pt-PT","fr-CA","en-GB","en-US","es-419","sr-Latn","sr-Cyrl"]) choices.set(code,languageName(code));
  choices.delete("en"); choices.delete("de");
  return [...choices].sort((a,b)=>a[1].localeCompare(b[1],"en"));
}

export function languageAttributes(code) {
  const tag=documentLanguage(code);
  if (!tag) return "";
  const locale=new Intl.Locale(tag);
  const direction=locale.getTextInfo?.().direction || locale.textInfo?.direction ||
    (/^(Arab|Hebr|Syrc|Thaa|Nkoo|Adlm|Rohg|Samr|Mand)$/.test(locale.maximize().script) ? "rtl" : "ltr");
  return ' lang="'+tag+'" dir="'+direction+'"';
}

export function bindLanguagePicker(select) {
  const input=document.createElement("input");
  input.type="text";
  input.placeholder="Language code, e.g. fr-CH";
  input.setAttribute("aria-label","Custom document language code");
  input.hidden=true;
  select.after(input);
  function set(code) {
    if (code && documentLanguage(code) && !Array.from(select.options).some(option=>option.value===code)) {
      select.add(new Option(languageName(code)+" ("+code+")",code),select.options[select.length-1]);
    }
    select.value=code;
    input.hidden=true;
    input.value="";
  }
  select.addEventListener("change",()=>{
    input.hidden=select.value!=="other";
    if (!input.hidden) input.focus();
  });
  function read() {
    if (select.value!=="other") return select.value;
    const code=documentLanguage(input.value.trim());
    if (!code) throw Error("Enter a language code such as fr-CH, or choose a language from the list.");
    set(code);
    select.dispatchEvent(new Event("change",{bubbles:true}));
    return code;
  }
  input.addEventListener("change",()=>{ if (documentLanguage(input.value.trim())) read(); });
  return {set,read};
}
