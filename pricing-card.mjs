export function formatMarketMoney(market,currency,minorUnits,displayLocale){
  const locale=({IN:"en-IN",DE:"de-DE",US:"en-US",GB:"en-GB",AU:"en-AU"})[market] || "en-IE";
  const formatter=new Intl.NumberFormat(displayLocale || locale,{style:"currency",currency,minimumFractionDigits:currency==="INR"?0:2});
  if(market!=="AU")return formatter.format(minorUnits/100);
  return formatter.formatToParts(minorUnits/100).map(part=>part.type==="currency"?"A$":part.value).join("");
}
// Both the public offer and checkout compare terms against the current local one-month pass.
export function priceCard(plan, offers, checkout = false, displayLocale) {
  const {market, currency, amount, months} = plan;
  const locale = market === "IN" ? "en-IN" : ({DE:"de-DE",US:"en-US",GB:"en-GB",AU:"en-AU"})[market] || "en-IE";
  const money = minorUnits=>formatMarketMoney(market,currency,minorUnits,displayLocale);
  const monthlyPlan = offers.find(p => p.market === market && p.currency === currency && p.months === 1);
  const comparisonTotal = (monthlyPlan?.amount ?? 0) * months;
  const savings = comparisonTotal - amount;
  const discounted = months > 1 && savings > 0;
  const heading = checkout ? "h2" : "h3";
  const total = money(amount);
  const percent = discounted && new Intl.NumberFormat(locale, {
    style: "percent", maximumFractionDigits: 1
  }).format(savings / comparisonTotal);

  const details = `<div class="guide-term"><${heading}>${Number(months)} month${months === 1 ? "" : "s"}</${heading}>
    ${discounted ? `<span class="guide-saving">Save ${percent}</span>` : ""}</div>
    <p class="guide-reference">${discounted ? `<s>${money(monthlyPlan.amount)}</s> on a 1-month pass` : months === 1 ? "Standard monthly rate" : "Monthly equivalent"}</p>
    <p class="guide-rate"><strong>${money(amount / months)}</strong> <span>/ month</span></p>
    <div class="guide-payment"><p class="guide-total"><b>${total}</b> ${market==="US"?"plus applicable sales tax":"paid upfront"}</p>
      <p class="guide-difference">${discounted ? `Save ${money(savings)} over ${Number(months)} months` : "No automatic renewal"}</p></div>`;
  return {details, total};
}
