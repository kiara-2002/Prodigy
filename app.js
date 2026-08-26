/* PureScan — client-side prototype
   - Demo catalog gives instant, deterministic testing.
   - Open Food Facts is used for live UPC/EAN lookups.
   - Results are cached in localStorage for fast repeat scans.
*/
<!DOCTYPE html>
<html lang="en">
...
const CACHE_KEY = "purescan-cache-v1";
const CACHE_TTL = 1000 * 60 * 60 * 24 * 7;

const DEMO_PRODUCTS = {
  "850001234567": {
    code:"850001234567", name:"Clean Creatine Monohydrate", brand:"PureForm", category:"Creatine",
    ingredients:[
      {name:"Creatine Monohydrate", dose:"5 g", status:"good", note:"Clinically common daily dose"},
      {name:"Natural Flavor", dose:"—", status:"good", note:"No artificial flavor listed"},
      {name:"Stevia Leaf Extract", dose:"—", status:"good", note:"Sweetener"},
    ], blend:false, purityFlags:0, transparency:98, doseScore:98, purityScore:96,
    alternative:null
  },
  "850009876543": {
    code:"850009876543", name:"Extreme Energy Pre-Workout", brand:"PowerRush", category:"Pre-workout",
    ingredients:[
      {name:"Caffeine", dose:"350 mg", status:"good", note:"Effective stimulant range; individual tolerance varies"},
      {name:"L-Citrulline", dose:"2 g", status:"warn", note:"Below common studied pre-workout amounts"},
      {name:"Beta-Alanine", dose:"1.6 g", status:"warn", note:"Below commonly studied daily amounts"},
      {name:"Energy Matrix", dose:"4.2 g proprietary blend", status:"bad", note:"Individual quantities undisclosed"},
      {name:"Sucralose", dose:"—", status:"warn", note:"Artificial sweetener"},
      {name:"Red 40", dose:"—", status:"bad", note:"Artificial color"},
    ], blend:true, purityFlags:2, transparency:48, doseScore:61, purityScore:58,
    alternative:{name:"Clean Creatine + Caffeine Stack",reason:"Transparent active quantities with fewer artificial additives."}
  },
  "038100123456": {
    code:"038100123456", name:"Everyday Whey Protein", brand:"Athlete Nutrition", category:"Protein powder",
    ingredients:[
      {name:"Whey Protein Concentrate", dose:"24 g protein", status:"good", note:"Primary protein source"},
      {name:"Leucine", dose:"2.6 g", status:"good", note:"Supports protein quality"},
      {name:"Lecithin", dose:"—", status:"neutral", note:"Processing/emulsifier ingredient"},
      {name:"Sucralose", dose:"—", status:"warn", note:"Artificial sweetener"},
    ], blend:false, purityFlags:1, transparency:91, doseScore:90, purityScore:78,
    alternative:{name:"Unflavored Whey Isolate",reason:"Fewer additives and a simpler ingredient panel."}
  }
};

const $ = id => document.getElementById(id);
const cache = JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");

function saveCache(code, data) {
  cache[code] = { saved: Date.now(), data };
  localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
}

function cached(code) {
  const item = cache[code];
  return item && Date.now() - item.saved < CACHE_TTL ? item.data : null;
}

function scoreColor(score) {
  return score >= 80 ? "var(--good)" : score >= 60 ? "var(--warn)" : "var(--bad)";
}

function analyze(product) {
  const ingredients = product.ingredients || [];
  const dose = product.doseScore ?? 50;
  const purity = product.purityScore ?? Math.max(25, 100 - ((product.purityFlags || 0) * 12));
  const transparency = product.transparency ?? (product.blend ? 45 : 85);
  const overall = Math.round(dose * .4 + purity * .35 + transparency * .25);
  return {...product, doseScore:Math.round(dose), purityScore:Math.round(purity), transparency:Math.round(transparency), overall};
}

function render(product) {
  const p = analyze(product);
  $("results").classList.remove("hidden");
  $("productCategory").textContent = (p.category || "PRODUCT").toUpperCase();
  $("productName").textContent = p.name || "Unknown product";
  $("productMeta").textContent = [p.brand, p.code].filter(Boolean).join(" • ");

  $("overallScore").textContent = p.overall;
  $("scoreRing").style.setProperty("--score", p.overall);
  $("scoreRing").style.setProperty("--ring-color", scoreColor(p.overall));

  [["doseScore","doseBar",p.doseScore],["purityScore","purityBar",p.purityScore],["transparencyScore","transparencyBar",p.transparency]]
    .forEach(([text,bar,value]) => {
      $(text).textContent = value;
      $(bar).style.width = value + "%";
      $(bar).style.background = scoreColor(value);
    });

  $("ingredientCount").textContent = `${p.ingredients.length} ingredient${p.ingredients.length === 1 ? "" : "s"}`;
  $("ingredientList").innerHTML = p.ingredients.map(i => `
    <div class="ingredient">
      <div>
        <div class="ingredient-name">${escapeHtml(i.name)}</div>
        <div class="ingredient-meta">${escapeHtml(i.dose || "Quantity not listed")} • ${escapeHtml(i.note || "")}</div>
      </div>
      <div class="badges">
        <span class="badge ${i.status || "neutral"}">${labelFor(i.status)}</span>
      </div>
    </div>
  `).join("");

  $("blendWarning").classList.toggle("hidden", !p.blend);
  $("blendWarning").textContent = p.blend
    ? "Proprietary blend detected: individual active quantities are not fully disclosed, making clinical dose verification difficult."
    : "";

  const alt = p.alternative;
  $("alternativePanel").classList.toggle("hidden", !alt);
  if (alt) {
    $("alternativeName").textContent = alt.name;
    $("alternativeReason").textContent = alt.reason;
    $("alternativeBtn").onclick = () => {
      $("status").textContent = "Alternative recommendations are demo content in this prototype.";
    };
  }
}

function labelFor(status) {
  return ({good:"Effective / favorable",warn:"Review",bad:"Flag",neutral:"Neutral"})[status] || "Info";
}

function escapeHtml(value="") {
  return value.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
}

async function lookupUPC(code) {
  if (DEMO_PRODUCTS[code]) return DEMO_PRODUCTS[code];

  const local = cached(code);
  if (local) {
    $("latencyBadge").textContent = "Cached";
    return local;
  }

  $("latencyBadge").textContent = "Live lookup";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);

  try {
    const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`;
    const response = await fetch(url, {signal:controller.signal});
    if (!response.ok) throw new Error("Lookup failed");
    const json = await response.json();
    if (json.status !== 1 || !json.product) throw new Error("Product not found");

    const p = normalizeOFF(json.product, code);
    saveCache(code, p);
    return p;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeOFF(raw, code) {
  const name = raw.product_name || raw.product_name_en || "Unknown product";
  const brand = raw.brands || "Brand not listed";
  const category = (raw.categories || "Supplement").split(",")[0].trim();

  const ingredientText = raw.ingredients_text || raw.ingredients_text_en || "";
  const names = ingredientText
    ? ingredientText.split(/,|;|\n/).map(s => s.trim()).filter(Boolean).slice(0, 30)
    : [];

  const ingredients = names.map(name => {
    const lower = name.toLowerCase();
    let status = "neutral", note = "Label ingredient";
    if (/sucralose|aspartame|acesulfame|saccharin/.test(lower)) { status="warn"; note="Artificial sweetener"; }
    if (/red 40|yellow 5|yellow 6|blue 1|artificial color/.test(lower)) { status="bad"; note="Artificial color"; }
    if (/proprietary|matrix|blend/.test(lower)) { status="bad"; note="Possible blend / quantity opacity"; }
    if (/creatine|caffeine|citrulline|beta-alanine/.test(lower)) { status="good"; note="Active ingredient detected; dose requires label quantity"; }
    return {name, dose:"Quantity from API label data unavailable",status,note};
  });

  const hasBlend = /proprietary|matrix|blend/i.test(ingredientText);
  const flags = ingredients.filter(i => i.status === "bad").length;
  return {
    code, name, brand, category, ingredients, blend:hasBlend,
    purityFlags:flags,
    doseScore: ingredients.some(i => i.name.toLowerCase().includes("creatine")) ? 65 : 50,
    purityScore: Math.max(30, 100 - flags * 15),
    transparency: hasBlend ? 45 : 80,
    alternative: null
  };
}

async function runScan(code) {
  code = String(code).replace(/\D/g,"");
  if (!code) { $("status").textContent = "Enter a UPC or choose a demo barcode."; return; }
  $("upcInput").value = code;
  $("status").textContent = "Analyzing product…";
  const started = performance.now();
  try {
    const product = await lookupUPC(code);
    render(product);
    const ms = Math.round(performance.now() - started);
    $("latencyBadge").textContent = `${ms} ms`;
    $("status").textContent = product === DEMO_PRODUCTS[code]
      ? "Instant demo result loaded."
      : "Product analyzed from cached or Open Food Facts data.";
    $("results").scrollIntoView({behavior:"smooth", block:"start"});
  } catch (error) {
    $("latencyBadge").textContent = "No result";
    $("status").textContent = "We couldn't find that UPC. Try a demo barcode or another UPC/EAN.";
    $("results").classList.add("hidden");
  }
}

$("scanForm").addEventListener("submit", e => {
  e.preventDefault();
  runScan($("upcInput").value);
});

document.querySelectorAll(".demo-chip").forEach(btn => {
  btn.addEventListener("click", () => runScan(btn.dataset.demo));
});

$("clearBtn").addEventListener("click", () => {
  $("upcInput").value = "";
  $("results").classList.add("hidden");
  $("status").textContent = "";
  $("latencyBadge").textContent = "Ready";
  $("upcInput").focus();
});
