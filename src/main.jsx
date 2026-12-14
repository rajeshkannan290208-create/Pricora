import React, { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { Plus, Trash2, Shuffle, Calculator, Download, Lock, Unlock, RotateCcw } from "lucide-react";
import "./style.css";

const starterItems = [
  { id: 1, name: "Item A", quantity: 10, min: 50, max: 500, fixed: false, fixedPrice: "" },
  { id: 2, name: "Item B", quantity: 5, min: 100, max: 200, fixed: true, fixedPrice: 150 },
  { id: 3, name: "Item C", quantity: 8, min: 20, max: 500, fixed: false, fixedPrice: "" },
];

const MINIMUM_INCREASE_RATE = 0.05;
const minimumTotalForTarget = target => target * (1 + MINIMUM_INCREASE_RATE);
const roundUpToFive = price => Math.ceil(price / 5) * 5;
const roundDownToFive = price => Math.floor(price / 5) * 5;

const money = (n) => new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", maximumFractionDigits: 2
}).format(Number.isFinite(n) ? n : 0);

function validItem(item) {
  return item.name.trim() && Number(item.quantity) > 0 &&
    Number.isInteger(Number(item.min)) && Number.isInteger(Number(item.max)) &&
    Number(item.min) >= 0 && Number(item.max) >= Number(item.min) &&
    (item.fixed
      ? (Number.isInteger(Number(item.fixedPrice)) && Number(item.fixedPrice) % 5 === 0 &&
      Number(item.fixedPrice) >= Number(item.min) &&
      Number(item.fixedPrice) <= Number(item.max))
      : roundUpToFive(Number(item.min)) <= roundDownToFive(Number(item.max)));
}

// Randomized bounded allocation. Prices are integer rupees. For whole-number
// quantities it searches for the smallest reachable total at least 5% above the
// target. Decimal quantities use randomized trials and report the closest
// valid result at or above that threshold.
function distribute(items, target) {
  const minimumTotal = minimumTotalForTarget(target);
  const fixedTotal = items.reduce((s, x) =>
    s + (x.fixed ? Number(x.quantity) * Number(x.fixedPrice) : 0), 0);
  const adjustable = items.filter(x => !x.fixed);
  const maxTotal = fixedTotal + adjustable.reduce((s, x) =>
    s + Number(x.quantity) * roundDownToFive(Number(x.max)), 0);

  if (minimumTotal > maxTotal) {
    return { error: `The required total (${money(minimumTotal)}) exceeds the maximum possible total (${money(maxTotal)}).` };
  }

  if (!adjustable.length) {
    return fixedTotal + 0.000001 >= minimumTotal
      ? { prices: items.map(x => Number(x.fixedPrice)), total: fixedTotal }
      : { error: `All items are fixed. Their total must be at least ${money(minimumTotal)}.` };
  }

  const wholeQuantities = items.every(x => Number.isInteger(Number(x.quantity)));
  const scale = 100;
  const targetCents = Math.ceil(minimumTotal * scale);
  const q = items.map(x => Math.round(Number(x.quantity) * scale));
  const fixedCents = items.reduce((s, x, i) =>
    s + (x.fixed ? q[i] * Number(x.fixedPrice) : 0), 0);
  const adjIndexes = items.map((x, i) => !x.fixed ? i : -1).filter(i => i >= 0);

  // For integer quantities, use bounded dynamic programming to find the
  // smallest reachable total at or above the required minimum, then randomize
  // among valid price combinations that produce that total.
  if (wholeQuantities && targetCents - fixedCents <= 3000000) {
    const need = targetCents - fixedCents;
    const maxReach = Math.min(3000000, adjIndexes.reduce((s, i) =>
      s + q[i] * Number(items[i].max), 0));
    let reachable = new Uint8Array(maxReach + 1);
    reachable[0] = 1;
    const stages = [reachable];
    for (const i of adjIndexes) {
      const next = new Uint8Array(maxReach + 1);
      const qty = q[i] / scale;
      const lo = roundUpToFive(Number(items[i].min));
      const hi = roundDownToFive(Number(items[i].max));
      for (let sum = 0; sum <= maxReach; sum++) {
        if (!reachable[sum]) continue;
        for (let p = lo; p <= hi && sum + qty * p <= maxReach; p += 5) next[sum + qty * p] = 1;
      }
      reachable = next;
      stages.push(reachable);
    }
    let chosen = -1;
    for (let sum = Math.max(0, need); sum <= maxReach; sum++) {
      if (reachable[sum]) { chosen = sum; break; }
    }
    if (chosen >= 0) {
      let remaining = chosen;
      const prices = items.map(x => x.fixed ? Number(x.fixedPrice) : 0);
      for (let k = adjIndexes.length - 1; k >= 0; k--) {
        const i = adjIndexes[k], qty = Number(items[i].quantity);
        const candidates = [];
        for (let p = roundUpToFive(Number(items[i].min)); p <= roundDownToFive(Number(items[i].max)); p += 5) {
          const prev = remaining - qty * p;
          if (prev >= 0 && stages[k][prev]) candidates.push(p);
        }
        if (!candidates.length) return { error: "Could not construct a valid price combination. Try again." };
        const p = candidates[Math.floor(Math.random() * candidates.length)];
        prices[i] = p;
        remaining -= qty * p;
      }
      const total = items.reduce((s, x, i) => s + Number(x.quantity) * prices[i], 0);
      return { prices, total };
    }
  }

  // Decimal quantity / large-target fallback: randomized bounded trials.
  let best = null;
  for (let trial = 0; trial < 50000; trial++) {
    const prices = items.map(x => x.fixed ? Number(x.fixedPrice) : 0);
    let remaining = minimumTotal - fixedTotal;
    const order = [...adjIndexes].sort(() => Math.random() - 0.5);
    for (const i of order) {
      const item = items[i], qty = Number(item.quantity);
      const laterCapacity = order.slice(order.indexOf(i) + 1).reduce((s, j) =>
        s + Number(items[j].quantity) *
          (roundDownToFive(Number(items[j].max)) - roundUpToFive(Number(items[j].min))), 0);
      const low = roundUpToFive(Number(item.min));
      const high = roundDownToFive(Number(item.max));
      const ideal = Math.max(low, Math.min(high, (remaining - laterCapacity / 2) / qty));
      const spread = Math.max(5, Math.floor((high - low) * 0.35 / 5) * 5);
      prices[i] = Math.max(low, Math.min(high,
        Math.round((ideal + (Math.random() * 2 - 1) * spread) / 5) * 5));
      remaining -= qty * prices[i];
    }
    const total = items.reduce((s, x, i) => s + Number(x.quantity) * prices[i], 0);
    if (total + 0.000001 >= minimumTotal && (!best || total < best.total)) best = { prices, total };
    if (best && best.total - minimumTotal < 0.01) break;
  }
  return best || { error: "Couldn't find a valid allocation. Try a nearby target or use whole-number quantities." };
}

function App() {
  const [items, setItems] = useState(starterItems);
  const [target, setTarget] = useState("3500");
  const [results, setResults] = useState(null);
  const [priceDrafts, setPriceDrafts] = useState([]);
  const [notice, setNotice] = useState("");

  const totals = useMemo(() => ({
    min: items.reduce((s, x) => s + Number(x.quantity || 0) *
      (x.fixed ? Number(x.fixedPrice || 0) : roundUpToFive(Number(x.min || 0))), 0),
    max: items.reduce((s, x) => s + Number(x.quantity || 0) *
      (x.fixed ? Number(x.fixedPrice || 0) : roundDownToFive(Number(x.max || 0))), 0)
  }), [items]);

  function update(id, field, value) {
    setItems(prev => prev.map(x => x.id === id ? { ...x, [field]: value } : x));
    setResults(null);
    setPriceDrafts([]);
    setNotice("");
  }
  function addItem() {
    setItems(prev => [...prev, { id: Date.now(), name: `Item ${String.fromCharCode(65 + prev.length)}`, quantity: 1, min: 0, max: 100, fixed: false, fixedPrice: "" }]);
    setResults(null);
    setPriceDrafts([]);
  }
  function removeItem(id) {
    setItems(prev => prev.filter(x => x.id !== id));
    setResults(null);
    setPriceDrafts([]);
  }
  function updateResultPrice(index, value) {
    setPriceDrafts(prev => prev.map((price, i) => i === index ? value : price));
    if (!value.trim()) return;
    const price = Number(value);
    const item = items[index];
    if (!Number.isInteger(price) || price % 5 !== 0 ||
      price < roundUpToFive(Number(item.min)) || price > roundDownToFive(Number(item.max))) return;
    setResults(prev => {
      if (!prev) return prev;
      const prices = [...prev.prices];
      prices[index] = price;
      const total = items.reduce((sum, current, i) =>
        sum + Number(current.quantity) * prices[i], 0);
      return { prices, total };
    });
  }
  function calculate() {
    setNotice("");
    setPriceDrafts([]);
    if (!items.length) return setNotice("Add at least one item.");
    if (items.some(x => !validItem(x))) return setNotice("Check every row: quantity must be positive, each price range must include a multiple of 5, and fixed prices must be multiples of 5 within the minimum and maximum.");
    const amount = Number(target);
    if (!Number.isFinite(amount) || amount < 0) return setNotice("Enter a valid target amount.");
    const result = distribute(items, amount);
    if (result.error) {
      setResults(null);
      return setNotice(result.error);
    }
    setResults(result);
    setPriceDrafts(result.prices.map(String));
  }
  function exportCsv() {
    if (!results) return;
    if (results.total + 0.000001 < minimumTotalForTarget(Number(target))) return;
    const rows = [["Item", "Quantity / Length", "Minimum price", "Maximum price", "Fixed price", "Final unit price", "Line total"]];
    items.forEach((x, i) => rows.push([x.name, x.quantity, x.min, x.max, x.fixed ? x.fixedPrice : "", results.prices[i], Number(x.quantity) * results.prices[i]]));
    rows.push(["", "", "", "", "", "Grand total", results.total]);
    const csv = rows.map(row => row.map(v => `"${String(v).replaceAll('"', '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "price-distribution.csv"; a.click();
    URL.revokeObjectURL(url);
  }

  return <main className="shell" id="top">
    <header className="topbar">
      <a className="brand" href="#top" aria-label="PRICORA home"><span className="brand-logo-window"><img src="/pricora-logo.png" alt="" /></span><div><strong>PRICORA</strong><span>EVERY PRICE. PERFECTLY DISTRIBUTED.</span></div></a>
      <nav className="top-nav" aria-label="Main navigation"><a href="#top">Workspace</a><a href="#configuration">Configure</a><a href="#results">Results</a></nav>
      <div className="top-tag"><span className="pulse"></span> Pricing engine online</div>
    </header>

    <section className="hero">
      <div className="hero-copy">
        <div className="eyebrow"><span className="eyebrow-line"></span> PRICE PLANNING / 01</div>
        <h1>Precision in<br/>every <em>price.</em></h1>
        <p>Thoughtful price distribution, designed around your target. Set your boundaries and let every number find its place.</p>
        <a className="hero-link" href="#configuration">Explore your workspace <span>↘</span></a>
      </div>
      <div className="hero-still" aria-hidden="true">
        <div className="hero-orbit orbit-one"></div><div className="hero-orbit orbit-two"></div>
        <div className="hero-object">
          <div className="object-cap"></div>
          <div className="object-glass"><span className="object-monogram">₹</span><span className="object-name">PRICE<br/>PILOT</span><span className="object-rule"></span><span className="object-caption">SMART DISTRIBUTION</span></div>
        </div>
        <div className="hero-stamp stamp-top"><span>05</span><small>PRICE<br/>INCREMENT</small></div>
        <div className="hero-stamp stamp-bottom"><span>5%</span><small>MINIMUM<br/>INCREASE</small></div>
      </div>
    </section>

    <section className="summary-grid">
      <div className="summary-card"><span>MINIMUM POSSIBLE</span><strong>{money(totals.min)}</strong><small>Based on your current limits</small></div>
      <div className="summary-card"><span>MAXIMUM POSSIBLE</span><strong>{money(totals.max)}</strong><small>Based on your current limits</small></div>
      <div className="summary-card target-card"><span>TARGET AMOUNT</span><div className="target-input"><span>₹</span><input value={target} onChange={e => {setTarget(e.target.value);setResults(null);setPriceDrafts([]);}} type="number" min="0" placeholder="Enter target"/></div><small>Final amount must be at least 5% above</small></div>
    </section>

    <section className="panel" id="configuration">
      <div className="panel-heading"><div><div className="eyebrow">01 / ITEM CONFIGURATION</div><h2>Your item list</h2></div><button className="secondary-btn" onClick={addItem}><Plus size={16}/> Add item</button></div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>ITEM NAME</th><th>QUANTITY / LENGTH</th><th>MIN PRICE (₹)</th><th>MAX PRICE (₹)</th><th>FIXED PRICE</th><th></th></tr></thead>
          <tbody>{items.map((item, index) => <tr key={item.id}>
            <td><input className="cell-input name-input" value={item.name} onChange={e => update(item.id, "name", e.target.value)} placeholder="Item name"/></td>
            <td><input className="cell-input" type="number" min="0.01" step="any" value={item.quantity} onChange={e => update(item.id, "quantity", e.target.value)}/></td>
            <td><input className="cell-input" type="number" min="0" step="1" value={item.min} onChange={e => update(item.id, "min", e.target.value)}/></td>
            <td><input className="cell-input" type="number" min="0" step="1" value={item.max} onChange={e => update(item.id, "max", e.target.value)}/></td>
            <td><div className="fixed-cell"><button className={`lock-btn ${item.fixed ? "locked" : ""}`} title={item.fixed ? "Unlock price" : "Set fixed price"} onClick={() => update(item.id, "fixed", !item.fixed)}>{item.fixed ? <Lock size={14}/> : <Unlock size={14}/>}</button>{item.fixed ? <input className="cell-input fixed-input" type="number" min={roundUpToFive(Number(item.min))} max={roundDownToFive(Number(item.max))} step="5" value={item.fixedPrice} onChange={e => update(item.id, "fixedPrice", e.target.value)}/> : <span className="optional">Optional</span>}</div></td>
            <td><button className="icon-btn danger" onClick={() => removeItem(item.id)} aria-label="Remove item"><Trash2 size={16}/></button></td>
          </tr>)}</tbody>
        </table>
      </div>
      <div className="table-foot"><span>{items.length} item{items.length === 1 ? "" : "s"} added</span><span><span className="dot"></span> Fixed prices stay unchanged</span></div>
      {notice && <div className="alert">{notice}</div>}
      <div className="action-row"><div className="helper"><Shuffle size={16}/> Randomized prices · unit prices in multiples of ₹5</div><button className="primary-btn" onClick={calculate}><Shuffle size={17}/> Distribute prices</button></div>
    </section>

    {results && <section className="panel result-panel" id="results">
      <div className="panel-heading"><div><div className="eyebrow">02 / DISTRIBUTION RESULT</div><h2>Your adjusted prices</h2></div><button className="secondary-btn" onClick={exportCsv} disabled={results.total + 0.000001 < minimumTotalForTarget(Number(target))}><Download size={16}/> Export CSV</button></div>
      <div className="result-table-wrap"><table className="result-table">
        <thead><tr><th>ITEM</th><th>QUANTITY</th><th>FINAL UNIT PRICE</th><th>LINE TOTAL</th><th>STATUS</th></tr></thead>
        <tbody>{items.map((x, i) => <tr key={x.id}><td><strong>{x.name}</strong></td><td>{x.quantity}</td><td className="price">{x.fixed ? money(results.prices[i]) : <input className="cell-input result-price-input" type="number" min={roundUpToFive(Number(x.min))} max={roundDownToFive(Number(x.max))} step="5" value={priceDrafts[i] ?? results.prices[i]} onChange={e => updateResultPrice(i, e.target.value)} onBlur={() => setPriceDrafts(prev => prev.map((price, draftIndex) => draftIndex === i ? String(results.prices[i]) : price))} aria-label={`Final unit price for ${x.name}`}/>}</td><td>{money(Number(x.quantity) * results.prices[i])}</td><td>{x.fixed ? <span className="status fixed-status"><Lock size={12}/> Fixed</span> : <span className="status auto-status">Editable</span>}</td></tr>)}</tbody>
      </table></div>
      {results.total + 0.000001 < minimumTotalForTarget(Number(target)) && <div className="alert">Adjusted prices put the final amount below the required 5% increase ({money(minimumTotalForTarget(Number(target)))}). Increase one or more prices to enable export.</div>}
      <div className="grand-total"><div><span>FINAL CALCULATED AMOUNT</span><strong>{money(results.total)}</strong><small>{money(results.total - Number(target))} above target</small></div><div className="total-icon"><Calculator size={23}/></div></div>
      <div className="result-actions"><button className="secondary-btn" onClick={() => {setResults(null);setPriceDrafts([]);}}><RotateCcw size={15}/> Adjust inputs</button><span>Auto prices are editable in multiples of ₹5; final amount stays at least 5% above target.</span></div>
    </section>}

    <footer><span className="copyright">© {new Date().getFullYear()} PRICORA. All rights reserved.</span><span className="footer-tagline">EVERY PRICE. PERFECTLY DISTRIBUTED.</span><span className="footer-credit">Built by <strong>Rajesh Kannan</strong></span><span className="footer-note">Pricing estimates are for planning purposes.</span></footer>
  </main>;
}

createRoot(document.getElementById("root")).render(<App />);
