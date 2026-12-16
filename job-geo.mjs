import {countryNames} from "./countries.mjs";
const countryCodes = {germany: "DE", us: "US", india: "IN"};
const countryLabels = {
  germany: /\b(?:germany|deutschland)\b/i,
  us: /\b(?:united states|usa|u\.s\.a?\.?)\b/i,
  india: /\bindia\b/i,
};
const locations = {
  germany: /\b(?:berlin|munich|münchen|hamburg|frankfurt|cologne|köln|düsseldorf|dusseldorf|nuremberg|nürnberg|stuttgart|karlsruhe|dresden|leipzig|bonn|dortmund|hanover|hannover|baden-württemberg|bavaria|bayern|saxony|sachsen)\b/i,
  us: /\b(?:new york|san francisco|seattle|chicago|los angeles|austin|boston|atlanta|denver|houston|miami|san jose|san diego|washington dc|portland|california|texas|colorado|florida|massachusetts|new jersey|illinois|virginia|pennsylvania)\b/i,
  india: /\b(?:bengaluru|bangalore|mumbai|bombay|thane|delhi|ncr|gurgaon|gurugram|noida|ghaziabad|faridabad|hyderabad|secunderabad|chennai|madras|pune|pimpri|kolkata|calcutta|ahmedabad|gandhinagar|vadodara|baroda|surat|kochi|cochin|thiruvananthapuram|trivandrum|jaipur|chandigarh|mohali|indore|bhopal|coimbatore|mysuru|mysore|nagpur|lucknow|kanpur|patna|bhubaneswar|visakhapatnam|vizag|vijayawada|raipur|ranchi|guwahati|karnataka|maharashtra|tamil nadu|telangana|kerala|uttar pradesh|west bengal|gujarat|rajasthan|punjab|haryana|odisha|andhra pradesh|madhya pradesh)\b/i,
};
const usState = /,\s*(?:AL|AK|AZ|AR|CA|CO|CT|DC|DE|FL|GA|HI|IA|ID|IL|IN|KS|KY|LA|MA|MD|ME|MI|MN|MO|MS|MT|NC|ND|NE|NH|NJ|NM|NV|NY|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VA|VT|WA|WI|WV|WY)(?:\s*\d{5})?(?:$|\s*\()/;
const aliases = {bangalore:"bengaluru", bombay:"mumbai", gurgaon:"gurugram", calcutta:"kolkata", madras:"chennai", cochin:"kochi",
  cracow:"krakow",warszawa:"warsaw",praha:"prague",wien:"vienna",roma:"rome",milano:"milan",torino:"turin",
  lisboa:"lisbon",bruxelles:"brussels",brussel:"brussels",københavn:"copenhagen",goteborg:"gothenburg",göteborg:"gothenburg",
  mysore:"mysuru", baroda:"vadodara", trivandrum:"thiruvananthapuram", vizag:"visakhapatnam",
  münchen:"munich", munchen:"munich", muenchen:"munich", köln:"cologne", koln:"cologne", koeln:"cologne", nürnberg:"nuremberg", nurnberg:"nuremberg", nuernberg:"nuremberg", dusseldorf:"düsseldorf", hannover:"hanover", nyc:"new york"};
const place = (name, address) => ({name: name || "", city: address?.addressLocality || address?.city || "",
  region: address?.addressRegion || address?.region || "", country: address?.addressCountry || address?.country || ""});
const freeformPlaces = value => String(value ?? "").split(/;|\s+\|\s+|\s+\/\s+/).filter(Boolean).map(name => place(name));
function countryOf(value) {
  const explicit = String(value.country || "").trim();
  if (explicit) {
    const upper = explicit.toUpperCase();
    return Object.keys(countryCodes).find(country => countryCodes[country] === upper || countryLabels[country].test(explicit));
  }
  const name = [value.name, value.city, value.region].filter(Boolean).join(", ");
  const named = Object.keys(countryLabels).filter(country => countryLabels[country].test(name));
  if (named.length) return named.length === 1 ? named[0] : undefined;
  if (locations.germany.test(name) && /(?:^|[, (])DE(?:$|[, )])/.test(name)) return "germany";
  if (usState.test(name) || /(?:^|[, (])US(?:$|[, )])/.test(name)) return "us";
  if (/(?:^|[, (])DE(?:$|[, )])/.test(name)) return "germany";
  const inferred = Object.keys(locations).filter(country => locations[country].test(name));
  return inferred.length === 1 ? inferred[0] : undefined;
}

function locationWords(value) {
  return (String(value ?? "").normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).map(word => aliases[word] || word).join(" ").normalize("NFD").replace(/\p{M}/gu, "")
    .replace(/\bnew york city\b/g,"new york").replace(/\bfrankfurt am main\b/g,"frankfurt");
}

function indiaArea(query, searchable) {
  const regions = [
    [/^(?:new delhi|delhi ncr|ncr)$/, /(?:^| )(?:new delhi|delhi|ncr|noida|greater noida|gurugram|ghaziabad|faridabad)(?:$| )/],
    [/^(?:mumbai metropolitan region|mumbai metro|greater mumbai)$/, /(?:^| )(?:mumbai|thane|kalyan|dombivli)(?:$| )/],
    [/^(?:hyderabad metro|greater hyderabad)$/, /(?:^| )(?:hyderabad|secunderabad)(?:$| )/],
  ];
  return regions.some(([requested,location]) => requested.test(query) && location.test(searchable));
}

// ---------- Search areas ----------
// A city search can be widened to the city's metro area or to its whole state or region. Each metro lists the towns a
// commuter would consider; each state lists its name in the forms job sites use (English, local, abbreviation) and its
// main cities, so postings that give only a city still match the state.
const metroAreas = {
  germany: {
    berlin: ["berlin", "potsdam", "schönefeld", "teltow", "falkensee", "oranienburg", "bernau"],
    munich: ["munich", "garching", "unterföhring", "unterschleißheim", "pullach", "ismaning", "freising", "dachau", "starnberg", "oberhaching", "unterhaching", "planegg", "martinsried", "grünwald", "aschheim", "feldkirchen"],
    hamburg: ["hamburg", "norderstedt", "pinneberg", "ahrensburg", "wedel", "buxtehude"],
    frankfurt: ["frankfurt", "offenbach", "eschborn", "bad homburg", "oberursel", "darmstadt", "wiesbaden", "mainz", "neu isenburg", "langen", "rüsselsheim"],
    cologne: ["cologne", "bonn", "leverkusen", "hürth", "bergisch gladbach", "frechen", "troisdorf"],
    düsseldorf: ["düsseldorf", "neuss", "ratingen", "mettmann", "hilden", "krefeld", "duisburg", "mönchengladbach"],
    stuttgart: ["stuttgart", "böblingen", "sindelfingen", "esslingen", "ludwigsburg", "leinfelden", "fellbach", "waiblingen"],
    leipzig: ["leipzig", "halle", "markkleeberg", "schkeuditz"],
    nuremberg: ["nuremberg", "erlangen", "fürth", "herzogenaurach", "schwabach"],
    hanover: ["hanover", "hannover", "langenhagen", "garbsen", "laatzen"],
    karlsruhe: ["karlsruhe", "ettlingen", "bruchsal", "walldorf", "heidelberg", "mannheim"],
  },
  us: {
    "san francisco": ["san francisco", "oakland", "berkeley", "san jose", "palo alto", "mountain view", "menlo park", "sunnyvale", "redwood city", "santa clara", "cupertino", "san mateo", "south san francisco", "foster city", "fremont", "emeryville", "burlingame", "milpitas"],
    "new york": ["new york", "nyc", "manhattan", "brooklyn", "queens", "bronx", "jersey city", "hoboken", "newark", "stamford", "white plains", "long island city"],
    seattle: ["seattle", "bellevue", "redmond", "kirkland", "bothell", "tacoma", "everett"],
    boston: ["boston", "cambridge", "somerville", "waltham", "burlington", "lexington", "quincy", "woburn"],
    "los angeles": ["los angeles", "santa monica", "culver city", "pasadena", "burbank", "irvine", "long beach", "glendale", "el segundo", "playa vista"],
    chicago: ["chicago", "evanston", "oak brook", "schaumburg", "naperville", "deerfield"],
    austin: ["austin", "round rock", "cedar park", "georgetown"],
    washington: ["washington", "arlington", "alexandria", "bethesda", "reston", "mclean", "tysons", "herndon", "rockville", "silver spring", "fairfax"],
    denver: ["denver", "boulder", "aurora", "englewood", "broomfield", "lakewood"],
    atlanta: ["atlanta", "alpharetta", "marietta", "sandy springs", "duluth"],
    dallas: ["dallas", "fort worth", "plano", "irving", "frisco", "richardson", "addison"],
  },
  india: {
    bengaluru: ["bengaluru", "whitefield", "electronic city", "koramangala", "hebbal", "marathahalli", "yelahanka", "sarjapur", "hosur"],
    "new delhi": ["new delhi", "delhi", "ncr", "noida", "greater noida", "gurugram", "ghaziabad", "faridabad"],
    mumbai: ["mumbai", "navi mumbai", "thane", "kalyan", "dombivli", "powai", "andheri", "vashi"],
    pune: ["pune", "hinjewadi", "pimpri", "chinchwad", "kharadi", "hadapsar", "baner", "wakad"],
    hyderabad: ["hyderabad", "secunderabad", "gachibowli", "hitec city", "madhapur", "kondapur"],
    chennai: ["chennai", "sholinganallur", "guindy", "tambaram", "siruseri", "ambattur", "sriperumbudur"],
    kolkata: ["kolkata", "salt lake", "howrah", "new town", "rajarhat"],
    ahmedabad: ["ahmedabad", "gandhinagar"],
  },
};
const statesOf = {
  germany: [
    [["bavaria", "bayern", "by"], ["munich", "nuremberg", "augsburg", "regensburg", "ingolstadt", "würzburg", "erlangen", "fürth", "garching", "unterföhring", "pullach", "freising", "herzogenaurach", "bamberg", "bayreuth", "landshut", "passau", "rosenheim"]],
    [["berlin", "be"], ["berlin"]],
    [["brandenburg", "bb"], ["potsdam", "cottbus", "schönefeld", "teltow", "frankfurt oder", "oranienburg"]],
    [["hamburg", "hh"], ["hamburg"]],
    [["hesse", "hessen", "he"], ["frankfurt", "wiesbaden", "darmstadt", "kassel", "offenbach", "eschborn", "bad homburg", "gießen", "marburg", "fulda"]],
    [["north rhine westphalia", "nordrhein westfalen", "nrw", "nw"], ["cologne", "düsseldorf", "dortmund", "essen", "duisburg", "bochum", "bonn", "münster", "aachen", "bielefeld", "wuppertal", "gelsenkirchen", "neuss", "leverkusen", "krefeld", "mönchengladbach", "paderborn", "ratingen"]],
    [["baden württemberg", "baden wurttemberg", "bw"], ["stuttgart", "karlsruhe", "mannheim", "heidelberg", "freiburg", "ulm", "heilbronn", "pforzheim", "walldorf", "böblingen", "sindelfingen", "esslingen", "ludwigsburg", "tübingen", "konstanz"]],
    [["lower saxony", "niedersachsen", "ni"], ["hanover", "hannover", "braunschweig", "wolfsburg", "osnabrück", "oldenburg", "göttingen", "hildesheim"]],
    [["saxony", "sachsen", "sn"], ["leipzig", "dresden", "chemnitz", "zwickau"]],
    [["saxony anhalt", "sachsen anhalt", "st"], ["magdeburg", "halle"]],
    [["thuringia", "thüringen", "th"], ["erfurt", "jena", "weimar", "gera"]],
    [["rhineland palatinate", "rheinland pfalz", "rp"], ["mainz", "ludwigshafen", "koblenz", "trier", "kaiserslautern"]],
    [["schleswig holstein", "sh"], ["kiel", "lübeck", "flensburg", "norderstedt"]],
    [["bremen", "hb"], ["bremen", "bremerhaven"]],
    [["saarland", "sl"], ["saarbrücken"]],
    [["mecklenburg vorpommern", "mecklenburg western pomerania", "mv"], ["rostock", "schwerin", "greifswald"]],
  ],
  us: [
    [["california", "ca"], ["san francisco", "los angeles", "san diego", "san jose", "oakland", "palo alto", "mountain view", "menlo park", "sunnyvale", "santa clara", "cupertino", "redwood city", "irvine", "santa monica", "berkeley", "sacramento", "pasadena", "fremont"]],
    [["new york", "ny"], ["new york", "nyc", "brooklyn", "manhattan", "buffalo", "rochester", "albany", "white plains"]],
    [["washington", "wa"], ["seattle", "bellevue", "redmond", "kirkland", "tacoma", "spokane"]],
    [["massachusetts", "ma"], ["boston", "cambridge", "somerville", "waltham", "worcester"]],
    [["texas", "tx"], ["austin", "dallas", "houston", "san antonio", "plano", "irving", "fort worth", "frisco"]],
    [["illinois", "il"], ["chicago", "evanston", "naperville", "schaumburg"]],
    [["colorado", "co"], ["denver", "boulder", "colorado springs"]],
    [["georgia", "ga"], ["atlanta", "alpharetta", "savannah"]],
    [["virginia", "va"], ["arlington", "alexandria", "reston", "mclean", "richmond", "herndon"]],
    [["district of columbia", "dc"], ["washington"]],
    [["new jersey", "nj"], ["jersey city", "hoboken", "newark", "princeton"]],
    [["florida", "fl"], ["miami", "tampa", "orlando", "jacksonville"]],
    [["north carolina", "nc"], ["raleigh", "charlotte", "durham"]],
    [["pennsylvania", "pa"], ["philadelphia", "pittsburgh"]],
    [["oregon", "or"], ["portland"]],
    [["utah", "ut"], ["salt lake city", "lehi"]],
    [["arizona", "az"], ["phoenix", "scottsdale", "tempe"]],
    [["michigan", "mi"], ["detroit", "ann arbor"]],
    [["minnesota", "mn"], ["minneapolis", "st paul"]],
    [["ohio", "oh"], ["columbus", "cleveland", "cincinnati"]],
    [["maryland", "md"], ["baltimore", "bethesda", "rockville", "silver spring"]],
    ...["Alabama|AL","Alaska|AK","Arkansas|AR","Connecticut|CT","Delaware|DE","Hawaii|HI",
      "Idaho|ID","Indiana|IN","Iowa|IA","Kansas|KS","Kentucky|KY","Louisiana|LA","Maine|ME",
      "Mississippi|MS","Missouri|MO","Montana|MT","Nebraska|NE","Nevada|NV","New Hampshire|NH",
      "New Mexico|NM","North Dakota|ND","Oklahoma|OK","Rhode Island|RI","South Carolina|SC",
      "South Dakota|SD","Tennessee|TN","Vermont|VT","West Virginia|WV","Wisconsin|WI",
      "Wyoming|WY"].map(pair=>[pair.toLowerCase().split("|"),[]]),
  ],
  india: [
    [["karnataka", "ka"], ["bengaluru", "mysuru", "mangaluru", "hubli", "whitefield", "electronic city"]],
    [["maharashtra", "mh"], ["mumbai", "pune", "navi mumbai", "thane", "nagpur", "nashik", "hinjewadi"]],
    [["delhi", "nct of delhi", "dl"], ["new delhi", "delhi"]],
    [["haryana", "hr"], ["gurugram", "faridabad", "panchkula"]],
    [["uttar pradesh", "up"], ["noida", "greater noida", "ghaziabad", "lucknow", "kanpur"]],
    [["telangana", "tg", "ts"], ["hyderabad", "secunderabad", "warangal", "gachibowli"]],
    [["tamil nadu", "tn"], ["chennai", "coimbatore", "madurai", "tiruchirappalli"]],
    [["west bengal", "wb"], ["kolkata", "howrah", "durgapur"]],
    [["gujarat", "gj"], ["ahmedabad", "gandhinagar", "surat", "vadodara", "rajkot"]],
    [["kerala", "kl"], ["kochi", "thiruvananthapuram", "kozhikode"]],
    [["rajasthan", "rj"], ["jaipur", "udaipur", "jodhpur"]],
    [["andhra pradesh", "ap"], ["visakhapatnam", "vijayawada"]],
    [["punjab", "pb"], ["mohali", "ludhiana", "amritsar"]],
    [["madhya pradesh", "mp"], ["indore", "bhopal"]],
    [["odisha", "od"], ["bhubaneswar"]],
  ],
};
const has = (haystack, phrase) => (" " + haystack + " ").includes(" " + locationWords(phrase) + " ");
// The words a place must contain for the chosen area, or null when the area is the city itself.
function areaTerms(country, query, area) {
  if (!query || area === "city") return null;
  if (area === "metro") {
    const metro = Object.entries(metroAreas[country] || {}).find(([city, towns]) => locationWords(city) === query || towns.some(t => locationWords(t) === query));
    return metro ? metro[1] : null;
  }
  // "state": the state the query names, or the state that contains the city the query names.
  const state = (statesOf[country] || []).find(([names, cities]) => names.some(n => locationWords(n) === query) || cities.some(c => locationWords(c) === query));
  return state ? [...state[0].filter(name => name.length > 2), ...state[1]] : null;
}
function matchesArea(value, country, query, area) {
  const terms = areaTerms(country, query, area);
  const searchable = locationWords([value.name, value.city, value.region].filter(Boolean).join(" "));
  if (!terms) return null;

  // Two-letter state codes only count in the region field, where "CA" or "BY" is unambiguous.
  if (area === "state") {
    const state = (statesOf[country] || []).find(([names, cities]) => names.some(n => locationWords(n) === query) || cities.some(c => locationWords(c) === query));
    const region = locationWords(value.region || "");
    if (state && region && (statesOf[country] || []).some(([names]) => names.some(n => locationWords(n)===region))) {
      return state[0].some(n => locationWords(n)===region);
    }
    const parts=String(value.name || "").split(",").slice(1).map(locationWords);
    if (state && state[0].some(n => n.length===2 && parts.includes(locationWords(n)))) return true;
  }
  return terms.some(term => has(searchable, term));
}

function matchedPlaces(job, country, location, area = "city") {
  const queryParts = String(location || "").split(",").map(locationWords).filter(Boolean);
  const [query, ...qualifiers] = queryParts;
  const places = job.places?.length ? job.places : freeformPlaces(job.location);
  return places.filter(value => {
    const countryName = countryOf(value);
    if (countryName !== country) return false;
    if (!query) return true;
    const locality=s=>locationWords(s).replace(country==="germany"?/^\d{5} /:/^\d{6} /,"");
    const city = locality(value.city);
    const region = locationWords(value.region);
    const components = String(value.name || "").split(/[,;()]/).map(locality).filter(Boolean);
    const labels = new Set([city, region, ...components]);
    const states=statesOf[country] || [];
    const explicitRegions=new Set([region,...components.slice(1)].filter(Boolean));
    const state = states.find(([names])=>names.some(n=>explicitRegions.has(locationWords(n)))) ||
      states.find(([names,cities])=>[...names,...cities].some(n => labels.has(locationWords(n))));
    const qualifierMatches = part => labels.has(part) || countryLabels[country].test(part) ||
      part===countryCodes[country].toLowerCase() || state?.[0].some(n => locationWords(n)===part);
    if (!qualifiers.every(qualifierMatches)) return false;
    if (area !== "city") {
      const widened = matchesArea(value,country,query,area);
      if (widened !== null) return widened;
      if (country === "india" && indiaArea(query,components.join(" "))) return true;
    }
    if (city) return city === query;
    // Explicit neighbourhood + parent city, never infer a city merely from a nearby town.
    if(country==="india" && components[1]===query &&
      ((query==="bengaluru" && /^(?:whitefield|electronic city|koramangala|indiranagar|hsr layout)$/.test(components[0])) ||
       (query==="mumbai" && /^(?:andheri(?: west| east)?|powai|bandra(?: west| east)?|dadar|worli)$/.test(components[0]))))return true;
    // The first location component is the locality. A listing in Buffalo, New York
    // must not match a city-only search for New York.
    return components[0] === query || (components[0] === "remote" && components[1] === query);
  });
}

// ---------- Countries beyond Germany, the US and India ----------
// Job search works in any of these countries through the worldwide sources. Each country has the names job sites use
// for it and its main cities, so a posting that gives only "Toronto" or "Dubai" is still placed in the right country.
const worldCountries = {
  GB: {name: "United Kingdom", names: ["united kingdom", "uk", "great britain", "england", "scotland", "wales", "northern ireland", "britain"], cities: ["london", "manchester", "birmingham", "edinburgh", "glasgow", "leeds", "bristol", "cambridge", "oxford", "liverpool", "belfast", "cardiff", "reading", "sheffield", "nottingham", "newcastle"]},
  IE: {name: "Ireland", names: ["ireland", "eire"], cities: ["dublin", "cork", "galway", "limerick"]},
  FR: {name: "France", names: ["france"], cities: ["paris", "lyon", "marseille", "toulouse", "nice", "nantes", "lille", "bordeaux", "strasbourg", "montpellier", "rennes", "sophia antipolis"]},
  NL: {name: "Netherlands", names: ["netherlands", "the netherlands", "holland", "nederland"], cities: ["amsterdam", "rotterdam", "the hague", "den haag", "utrecht", "eindhoven", "groningen", "delft", "leiden"]},
  BE: {name: "Belgium", names: ["belgium", "belgique", "belgie"], cities: ["brussels", "antwerp", "ghent", "leuven", "liege"]},
  LU: {name: "Luxembourg", names: ["luxembourg"], cities: ["luxembourg city", "esch sur alzette"]},
  CH: {name: "Switzerland", names: ["switzerland", "schweiz", "suisse"], cities: ["zurich", "zürich", "geneva", "basel", "lausanne", "bern", "zug", "lugano"]},
  AT: {name: "Austria", names: ["austria", "österreich", "osterreich"], cities: ["vienna", "wien", "graz", "linz", "salzburg", "innsbruck"]},
  ES: {name: "Spain", names: ["spain", "españa", "espana"], cities: ["madrid", "barcelona", "valencia", "seville", "sevilla", "malaga", "bilbao", "zaragoza"]},
  PT: {name: "Portugal", names: ["portugal"], cities: ["lisbon", "lisboa", "porto", "braga", "coimbra"]},
  IT: {name: "Italy", names: ["italy", "italia"], cities: ["milan", "milano", "rome", "roma", "turin", "torino", "naples", "bologna", "florence", "firenze"]},
  PL: {name: "Poland", names: ["poland", "polska"], cities: ["warsaw", "warszawa", "krakow", "kraków", "wroclaw", "wrocław", "gdansk", "gdańsk", "poznan", "poznań", "lodz", "katowice"]},
  CZ: {name: "Czechia", names: ["czechia", "czech republic"], cities: ["prague", "praha", "brno", "ostrava"]},
  SE: {name: "Sweden", names: ["sweden", "sverige"], cities: ["stockholm", "gothenburg", "göteborg", "malmo", "malmö", "uppsala"]},
  NO: {name: "Norway", names: ["norway", "norge"], cities: ["oslo", "bergen", "trondheim", "stavanger"]},
  DK: {name: "Denmark", names: ["denmark", "danmark"], cities: ["copenhagen", "københavn", "aarhus", "odense"]},
  FI: {name: "Finland", names: ["finland", "suomi"], cities: ["helsinki", "espoo", "tampere", "oulu"]},
  EE: {name: "Estonia", names: ["estonia"], cities: ["tallinn", "tartu"]},
  RO: {name: "Romania", names: ["romania"], cities: ["bucharest", "cluj napoca", "iasi", "timisoara"]},
  GR: {name: "Greece", names: ["greece"], cities: ["athens", "thessaloniki"]},
  CA: {name: "Canada", names: ["canada"], cities: ["toronto", "vancouver", "montreal", "montréal", "ottawa", "calgary", "edmonton", "waterloo", "quebec", "winnipeg", "halifax", "mississauga"]},
  MX: {name: "Mexico", names: ["mexico", "méxico"], cities: ["mexico city", "ciudad de mexico", "guadalajara", "monterrey"]},
  BR: {name: "Brazil", names: ["brazil", "brasil"], cities: ["são paulo", "sao paulo", "rio de janeiro", "belo horizonte", "curitiba", "porto alegre", "brasilia"]},
  AR: {name: "Argentina", names: ["argentina"], cities: ["buenos aires", "cordoba", "rosario"]},
  CL: {name: "Chile", names: ["chile"], cities: ["santiago"]},
  CO: {name: "Colombia", names: ["colombia"], cities: ["bogota", "bogotá", "medellin", "medellín", "cali"]},
  AU: {name: "Australia", names: ["australia"], cities: ["sydney", "melbourne", "brisbane", "perth", "adelaide", "canberra", "gold coast"]},
  NZ: {name: "New Zealand", names: ["new zealand", "aotearoa"], cities: ["auckland", "wellington", "christchurch"]},
  SG: {name: "Singapore", names: ["singapore"], cities: ["singapore"]},
  MY: {name: "Malaysia", names: ["malaysia"], cities: ["kuala lumpur", "penang", "johor bahru", "cyberjaya"]},
  ID: {name: "Indonesia", names: ["indonesia"], cities: ["jakarta", "surabaya", "bandung", "bali"]},
  PH: {name: "Philippines", names: ["philippines"], cities: ["manila", "makati", "taguig", "cebu", "quezon city"]},
  VN: {name: "Vietnam", names: ["vietnam", "viet nam"], cities: ["ho chi minh city", "hanoi", "da nang"]},
  TH: {name: "Thailand", names: ["thailand"], cities: ["bangkok", "chiang mai"]},
  JP: {name: "Japan", names: ["japan"], cities: ["tokyo", "osaka", "kyoto", "yokohama", "fukuoka", "nagoya"]},
  KR: {name: "South Korea", names: ["south korea", "korea", "republic of korea"], cities: ["seoul", "busan", "incheon", "pangyo"]},
  CN: {name: "China", names: ["china", "prc"], cities: ["beijing", "shanghai", "shenzhen", "guangzhou", "hangzhou", "chengdu"]},
  HK: {name: "Hong Kong", names: ["hong kong"], cities: ["hong kong", "kowloon"]},
  TW: {name: "Taiwan", names: ["taiwan"], cities: ["taipei", "hsinchu", "taichung"]},
  AE: {name: "United Arab Emirates", names: ["united arab emirates", "uae"], cities: ["dubai", "abu dhabi", "sharjah"]},
  SA: {name: "Saudi Arabia", names: ["saudi arabia", "ksa"], cities: ["riyadh", "jeddah", "dammam", "neom"]},
  QA: {name: "Qatar", names: ["qatar"], cities: ["doha"]},
  IL: {name: "Israel", names: ["israel"], cities: ["tel aviv", "jerusalem", "haifa", "herzliya"]},
  TR: {name: "Türkiye", names: ["turkey", "türkiye", "turkiye"], cities: ["istanbul", "ankara", "izmir"]},
  EG: {name: "Egypt", names: ["egypt"], cities: ["cairo", "alexandria", "giza"]},
  ZA: {name: "South Africa", names: ["south africa"], cities: ["johannesburg", "cape town", "durban", "pretoria"]},
  NG: {name: "Nigeria", names: ["nigeria"], cities: ["lagos", "abuja"]},
  KE: {name: "Kenya", names: ["kenya"], cities: ["nairobi", "mombasa"]},
  PK: {name: "Pakistan", names: ["pakistan"], cities: ["karachi", "lahore", "islamabad", "rawalpindi"]},
  BD: {name: "Bangladesh", names: ["bangladesh"], cities: ["dhaka", "chittagong"]},
  LK: {name: "Sri Lanka", names: ["sri lanka"], cities: ["colombo"]},
};
// The three markets with their own sources keep their own codes.
const deepMarkets = {DE: "germany", US: "us", IN: "india"};
for (const [country,name] of Object.entries(countryNames)) {
  const code=country.toUpperCase();
  if (!Object.hasOwn(countryCodes,country) && !Object.hasOwn(worldCountries,code))
    worldCountries[code]={name,names:[name],cities:[]};
}
const countryTerms=Object.entries(worldCountries).map(([code,c])=>({code,names:c.names.map(locationWords),cities:c.cities.map(locationWords)}));
const hasWord = (text, phrase) => (" " + text + " ").includes(" " + phrase + " ");

// The country a place is in, as an ISO code, or "" when it cannot be told. Explicit country fields win; otherwise the
// place text is matched against country names and main cities.
function worldPlaceCountry(value) {
  const explicit = String(value.country || "").trim();
  if (/^[A-Za-z]{2}$/.test(explicit)) return explicit.toUpperCase();
  if(explicit){
    const name=locationWords(explicit);
    const match=countryTerms.find(c=>c.names.includes(name));
    if(match)return match.code;
    const domestic=countryOf({country:explicit});
    if(domestic)return countryCodes[domestic];
  }
  const last=String(value.name || "").split(",").at(-1).trim();
  if(last){
    const trailing=locationWords(last);
    const exact=countryTerms.find(c=>c.names.includes(trailing));
    if(exact)return exact.code;
    const domestic=countryOf({country:last});
    if(domestic)return countryCodes[domestic];
  }
  const words = locationWords([value.name, value.city, value.region, explicit].filter(Boolean).join(" "));
  const named = countryTerms.filter(c=>c.names.some(n=>hasWord(words,n))).map(c=>c.code);
  if (named.length === 1) return named[0];
  const deep = countryOf(value);
  if (deep) return countryCodes[deep];
  const byCity = countryTerms.filter(c=>c.cities.some(city=>hasWord(words,city))).map(c=>c.code);
  return byCity.length === 1 ? byCity[0] : "";
}

// The places of a job that are in the chosen country (and region and city, when given). A job from a source that was
// asked for this country (sourceCountry) counts as in the country when its places do not say otherwise.
function matchedWorldPlaces(job, code, {region = "", city = "", requireRegion = false} = {}) {
  const places = job.places?.length ? job.places : freeformPlaces(job.location);
  const regionWords = locationWords(region), cityWords = locationWords(city);
  return places.filter(value => {
    const country = worldPlaceCountry(value);
    if (country ? country !== code : job.sourceCountry !== code) return false;
    const words = locationWords([value.name, value.city, value.region].filter(Boolean).join(" "));
    if (cityWords && !hasWord(words, cityWords)) return false;
    if (regionWords && !hasWord(words, regionWords) && (requireRegion || !(cityWords && hasWord(words, cityWords)))) return false;
    return true;
  });
}

export {countryNames, countryCodes, place, freeformPlaces, countryOf, locationWords, statesOf, metroAreas, aliases, matchedPlaces, worldCountries, deepMarkets, worldPlaceCountry, matchedWorldPlaces};
