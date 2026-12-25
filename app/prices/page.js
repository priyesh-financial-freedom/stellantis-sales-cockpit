"use client";

import { useEffect, useMemo, useState } from "react";
import CockpitNavigation from "../../components/CockpitNavigation";
import { supabase } from "../../lib/supabase";
import { loadProductMaster } from "../../lib/productMaster";
import { JEEP_PRICE_BASELINE, PRICE_LIST_EFFECTIVE_FROM } from "../../lib/jeepPriceList";
import { CITROEN_PRICE_BASELINE, CITROEN_PRICE_LIST_EFFECTIVE_FROM } from "../../lib/citroenPriceList";

const STORAGE_KEY = "stellantis-price-changes-v2";
const money = value => value == null || value === "" ? "—" : "₹" + Number(value).toLocaleString("en-IN", { maximumFractionDigits: 0 });
const dateLabel = value => value ? new Date(value + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
const parseDisplayDate = value => {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) return "";
  const [, dd, mm, yyyy] = match;
  const date = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
  if (date.getFullYear() !== Number(yyyy) || date.getMonth() !== Number(mm) - 1 || date.getDate() !== Number(dd)) return "";
  return `${yyyy}-${mm}-${dd}`;
};

export default function PricesPage() {
  const [changes, setChanges] = useState([]);
  const [brand, setBrand] = useState("Jeep");
  const [activeTab, setActiveTab] = useState("current");
  const [loaded, setLoaded] = useState(false);
  const [model, setModel] = useState("All");
  const [search, setSearch] = useState("");
  const [showFieldPicker, setShowFieldPicker] = useState(false);
  const [visibleFields, setVisibleFields] = useState(["gstRate", "dealerMargin", "esp"]);
  const [asOf, setAsOf] = useState(() => new Date().toISOString().slice(0, 10));
  const [asOfText, setAsOfText] = useState(() => new Date().toLocaleDateString("en-GB"));
  const [showForm, setShowForm] = useState(false);
  const [variantKey, setVariantKey] = useState("");
  const [effectiveDate, setEffectiveDate] = useState("");
  const [effectiveDateText, setEffectiveDateText] = useState("");
  const [basicPrice, setBasicPrice] = useState("");
  const [gstRate, setGstRate] = useState("");
  const [dealerMargin, setDealerMargin] = useState("");
  const [handlingCharges, setHandlingCharges] = useState("");
  const [ndp, setNdp] = useState("");
  const [esp, setEsp] = useState("");
  const [accessory, setAccessory] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [productMaster, setProductMaster] = useState({ models: [], variants: [] });

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        // Remove legacy bulletin-seeded browser entries; retain genuine manual revisions.
        const cleaned = Array.isArray(parsed) ? parsed.filter(change =>
          !/bulletin|nov(?:ember)?[ -]?2026/i.test([change.note, change.source].filter(Boolean).join(" "))
        ) : [];
        setChanges(cleaned);
      }
    } catch { /* Baseline list remains available if local storage is unavailable. */ }
    setLoaded(true);
  }, []);

  useEffect(() => {
    let active = true;
    async function loadSharedPriceHistory() {
      try {
        const master = await loadProductMaster();
        if (!active) return;
        setProductMaster(master);
        const historyResult = await supabase.from("sales_cockpit_variant_price_history").select("id,variant_id,effective_from,price_components,price_list_key,note,source").order("effective_from", { ascending: true });
        if (historyResult.error) throw historyResult.error;
        const sharedChanges = (historyResult.data || []).flatMap(item => {
          const variantRecord = master.variants.find(v => v.id === item.variant_id);
          const modelRecord = master.models.find(m => m.id === variantRecord?.model_id);
          if (!variantRecord || !modelRecord) return [];
          const variantKey = item.price_list_key || (modelRecord.brand === "Jeep"
            ? modelRecord.model_name + "||" + variantRecord.variant_name
            : "Citroën||" + modelRecord.model_name + "||" + variantRecord.variant_name + "||||");
          return [{ id: item.id, brand: modelRecord.brand, model: modelRecord.model_name, variant: variantRecord.variant_name, variantKey, effectiveDate: item.effective_from, prices: item.price_components || {}, note: item.note || "", persisted: true, source: item.source }];
        });
        if (active && sharedChanges.length) {
          setChanges(previous => {
            const merged = new Map(previous.map(change => [change.id, change]));
            sharedChanges.forEach(change => merged.set(change.id, change));
            return [...merged.values()].sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
          });
        }
      } catch (err) {
        if (active) setError("Shared price history could not be loaded: " + (err.message || "unknown error"));
      }
    }
    loadSharedPriceHistory();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(changes)); }
    catch { setError("Unable to save changes in this browser. Export or copy the changes before leaving this page."); }
  }, [changes, loaded]);

  const staticBaseline = brand === "Jeep" ? JEEP_PRICE_BASELINE : CITROEN_PRICE_BASELINE;
  const baseline = useMemo(() => {
    const known = new Set(staticBaseline.map(row => brand === "Jeep" ? row.model + "||" + row.variant : "Citroën||" + row.model + "||" + row.variant + "||" + (row.seating || "") + "||" + (row.option || "") + "||" + (row.vibePack || "")));
    const modelById = new Map(productMaster.models.map(item => [item.id, item]));
    const dynamic = productMaster.variants.flatMap(item => {
      const modelRecord = modelById.get(item.model_id);
      if (!modelRecord || modelRecord.brand !== brand) return [];
      const key = brand === "Jeep" ? modelRecord.model_name + "||" + item.variant_name : "Citroën||" + modelRecord.model_name + "||" + item.variant_name + "||||";
      if (known.has(key)) return [];
      return [{ model: modelRecord.model_name, variant: item.variant_name, basicPrice: null, gstRate: null, dealerMargin: null, ndp: null, esp: null, accessoryKitMrp: null, handlingCharges: null, totalGst: null }];
    });
    return [...staticBaseline, ...dynamic];
  }, [brand, productMaster, staticBaseline]);
  const effectiveFrom = brand === "Jeep" ? PRICE_LIST_EFFECTIVE_FROM : CITROEN_PRICE_LIST_EFFECTIVE_FROM;
  const variants = useMemo(() => baseline.map(row => ({
    ...row,
    key: brand === "Jeep" ? row.model + "||" + row.variant : "Citroën||" + row.model + "||" + row.variant + "||" + (row.seating || "") + "||" + (row.option || "") + "||" + (row.vibePack || ""),
    variant: [row.variant, row.seating, row.option, row.vibePack].filter(Boolean).join(" · ")
  })), [baseline, brand]);
  const models = useMemo(() => ["All", ...new Set(variants.map(row => row.model))], [variants]);
  const selectedVariant = variants.find(row => row.key === variantKey);

  const pricedRows = useMemo(() => {
    return variants.map(base => {
      const applicable = changes
        .filter(change => change.variantKey === base.key && change.effectiveDate <= asOf)
        .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
      const effectivePrices = applicable.reduce((prices, change) => ({ ...prices, ...change.prices }), {
        basicPrice: base.basicPrice, gstRate: base.gstRate ?? 0.4, dealerMargin: base.dealerMargin, ndp: base.ndp, esp: base.esp, accessoryKitMrp: base.accessoryKitMrp
      });
      const latest = applicable[applicable.length - 1];
      const hasPriceData = [effectivePrices.basicPrice, effectivePrices.ndp, effectivePrices.esp, effectivePrices.dealerMargin, effectivePrices.totalGst, effectivePrices.accessoryKitMrp, effectivePrices.handlingCharges]
        .some(value => value != null && value !== "" && Number.isFinite(Number(value)));
      const gstRate = effectivePrices.gstRate ?? (effectivePrices.basicPrice != null ? 0.4 : null);
      const dealerMargin = effectivePrices.dealerMargin ?? null;
      const handlingCharges = effectivePrices.handlingCharges ?? base.handlingCharges ?? (effectivePrices.basicPrice != null ? 1000 : null);
      const gstBeforeNdp = effectivePrices.basicPrice == null || gstRate == null ? null : Math.round(effectivePrices.basicPrice * gstRate);
      const totalGst = effectivePrices.totalGst ?? base.totalGst ?? (gstBeforeNdp == null ? null : Math.round(gstBeforeNdp + dealerMargin * gstRate + (handlingCharges || 0) * gstRate));
      return { ...base, ...effectivePrices, gstRate, dealerMargin, handlingCharges, gstBeforeNdp, totalGst, latestChange: latest || null, hasPriceData };
    }).filter(row => row.hasPriceData && (model === "All" || row.model === model) &&
      (row.variant + " " + row.model).toLowerCase().includes(search.toLowerCase()))
      .sort((a, b) => {
        const priceA = Number(a.esp);
        const priceB = Number(b.esp);
        if (!Number.isFinite(priceA) && !Number.isFinite(priceB)) return a.variant.localeCompare(b.variant);
        if (!Number.isFinite(priceA)) return 1;
        if (!Number.isFinite(priceB)) return -1;
        return priceA - priceB || a.variant.localeCompare(b.variant);
      });
  }, [variants, changes, asOf, model, search]);

  const priceTimeline = useMemo(() => {
    const dates = new Set([effectiveFrom]);
    changes.forEach(change => {
      if ((change.brand || "Jeep") === brand && change.prices?.esp != null) dates.add(change.effectiveDate);
    });
    return [...dates].sort((a, b) => a.localeCompare(b));
  }, [brand, changes, effectiveFrom, asOf]);

  const timelinePrice = (row, date) => {
    const applicable = changes
      .filter(change => (change.brand || "Jeep") === brand && change.variantKey === row.key && change.effectiveDate <= date && change.prices?.esp != null)
      .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
    const baselineVariant = variants.find(item => item.key === row.key);
    return applicable.length ? Number(applicable[applicable.length - 1].prices.esp) : (baselineVariant?.esp == null ? null : Number(baselineVariant.esp));
  };

  const groupedPricedRows = useMemo(() => {
    const groups = new Map();
    for (const row of pricedRows) {
      if (!groups.has(row.model)) groups.set(row.model, []);
      groups.get(row.model).push(row);
    }
    return [...groups.entries()].map(([name, rows]) => ({ name, rows }));
  }, [pricedRows]);

  const upcoming = useMemo(() => [...changes]
    .filter(change => variants.some(row => row.key === change.variantKey) && change.effectiveDate > asOf)
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate)), [changes, asOf, variants]);

  const visibleChanges = useMemo(() => changes.filter(change =>
    (change.brand || "Jeep") === brand &&
    (model === "All" || change.model === model) &&
    (change.model + " " + change.variant).toLowerCase().includes(search.toLowerCase())
  ).sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate)), [changes, brand, model, search]);

  function openForm() {
    setVariantKey("");
    setEffectiveDate("");
    setBasicPrice("");
    setGstRate("");
    setDealerMargin("");
    setHandlingCharges("");
    setNdp("");
    setEsp("");
    setAccessory("");
    setNote("");
    setError("");
    setShowForm(true);
  }

  async function saveChange(event) {
    event.preventDefault();
    setError("");
    if (!selectedVariant || !effectiveDate) {
      setError("Choose a variant and effective date.");
      return;
    }
    if (effectiveDate < effectiveFrom) {
      setError("The effective date cannot be earlier than 1 October 2026.");
      return;
    }
    if ([basicPrice, gstRate, dealerMargin, handlingCharges, ndp, esp, accessory].every(value => value === "")) {
      setError("Enter at least one revised price field.");
      return;
    }
    const collision = changes.some(change => change.variantKey === variantKey && change.effectiveDate === effectiveDate);
    if (collision && !window.confirm("A price change already exists for this variant and date. Add another entry for the same date?")) return;
    const prices = {};
    if (basicPrice !== "") prices.basicPrice = Number(basicPrice);
    if (gstRate !== "") prices.gstRate = Number(gstRate) / 100;
    if (dealerMargin !== "") prices.dealerMargin = Number(dealerMargin);
    if (handlingCharges !== "") prices.handlingCharges = Number(handlingCharges);
    if (ndp !== "") prices.ndp = Number(ndp);
    if (esp !== "") prices.esp = Number(esp);
    if (accessory !== "") prices.accessoryKitMrp = Number(accessory);
    const modelRecord = productMaster.models.find(item => item.brand === brand && item.model_name === selectedVariant.model);
    if (!modelRecord) { setError("This model is not in Product Master. Add it before recording a price change."); return; }
    let variantRecord = productMaster.variants.find(item => item.model_id === modelRecord.id && item.variant_name.toLowerCase() === selectedVariant.variant.toLowerCase());
    if (!variantRecord) {
      const created = await supabase.from("sales_cockpit_product_variants").insert({ model_id: modelRecord.id, variant_name: selectedVariant.variant, status: "Active" }).select("id,model_id,variant_name,status").single();
      if (created.error) { setError(created.error.message); return; }
      variantRecord = created.data;
      setProductMaster(previous => ({ ...previous, variants: [...previous.variants, variantRecord] }));
    }
    const saved = await supabase.from("sales_cockpit_variant_price_history").insert({
      variant_id: variantRecord.id, effective_from: effectiveDate, price_components: prices, price_list_key: variantKey, source: "Manual", note: note.trim() || null
    }).select("id").single();
    if (saved.error) { setError(saved.error.message); return; }
    setChanges(previous => [...previous, {
      id: saved.data.id, brand, variantKey, model: selectedVariant.model, variant: selectedVariant.variant,
      effectiveDate, prices, note: note.trim(), createdAt: new Date().toISOString(), persisted: true
    }].sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate)));
    setShowForm(false);
  }

  function exportChanges() {
    const blob = new Blob([JSON.stringify({ baselineEffectiveFrom: PRICE_LIST_EFFECTIVE_FROM, changes }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "jeep-price-change-register.json";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <main className="cockpit pricesPage">
      <header className="header">
        <div>
          <div className="eyebrow">STELLANTIS INDIA · PRODUCT INTELLIGENCE</div>
          <h1>Vehicle Price List</h1>
          <p className="subtitle">Jeep and Citroën · Effective-dated price reference</p>
        </div>
        <div className="pricesHeaderActions">
          <span className="pricesEffectiveBadge">Baseline effective 01 Oct 2026</span>
          <button type="button" className="primaryButton" onClick={openForm}>Schedule price change</button>
        </div>
      </header>

      <CockpitNavigation active="/prices" />

      <section className="pricesFilters">
        {activeTab === "current" && <label>Prices as on (DD/MM/YYYY)
          <div className="pricesDateControl">
            <input type="text" inputMode="numeric" placeholder="DD/MM/YYYY" aria-label="Prices as of (DD/MM/YYYY)" value={asOfText} onChange={event => { setAsOfText(event.target.value); const parsed = parseDisplayDate(event.target.value); if (parsed && parsed >= effectiveFrom) setAsOf(parsed); }} />
            <span className="pricesCalendarPicker">
              <span aria-hidden="true">▦</span>
              <input type="date" min={effectiveFrom} value={asOf} aria-label="Choose prices as of date from calendar" onChange={event => { const value = event.target.value; if (value) { setAsOf(value); setAsOfText(value.split("-").reverse().join("/")); } }} />
            </span>
          </div>
        </label>}
          <label className="pricesBrandSelect">Brand
            <select value={brand} onChange={event => { setBrand(event.target.value); setModel("All"); setSearch(""); setVariantKey(""); }}>
              <option value="Jeep">Jeep</option><option value="Citroën">Citroën</option>
            </select>
          </label>
        <label>Model
          <select value={model} onChange={event => setModel(event.target.value)}>
            {models.map(item => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label className="pricesSearch">Search variant
          <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search model or variant" />
        </label>
      </section>


      <div className="pricesTabs" role="tablist" aria-label="Price views">
        <button type="button" role="tab" aria-selected={activeTab === "current"} className={activeTab === "current" ? "pricesTab active" : "pricesTab"} onClick={() => setActiveTab("current")}>Price as on Date</button>
        <button type="button" role="tab" aria-selected={activeTab === "ladder"} className={activeTab === "ladder" ? "pricesTab active" : "pricesTab"} onClick={() => setActiveTab("ladder")}>Price Ladder</button>
      </div>

      {activeTab === "current" && (
      <section className="pricesTableWrap">
        <div className="pricesSectionHeading"><h2>Price list</h2><span>All amounts in INR</span></div>
        <div className="pricesFieldPicker">
          <button type="button" className="secondaryButton pricesFieldPickerButton" aria-expanded={showFieldPicker} onClick={() => setShowFieldPicker(open => !open)}>
            Choose fields to display <span>{visibleFields.length} selected ▾</span>
          </button>
          {showFieldPicker && <div className="pricesFieldPickerMenu">
            <div className="pricesFieldPickerActions"><strong>Displayed fields</strong><button type="button" className="textButton" onClick={() => setVisibleFields(["gstRate","basicPrice","gstBeforeNdp","ndp","dealerMargin","handlingCharges","totalGst","esp","accessoryKitMrp"])}>Select all</button><button type="button" className="textButton" onClick={() => setVisibleFields([])}>Clear</button></div>
            {[
              ["gstRate","GST"],["basicPrice","Basic Price"],["gstBeforeNdp","GST before NDP"],["ndp","NDP"],["dealerMargin","Dealer Margin"],["handlingCharges","Handling Charges"],["totalGst","Total GST"],["esp","ESP"],["accessoryKitMrp","Mandatory Primary Accessory Kit MRP (Inclusive GST)"],["priceStatus","Price status"]
            ].map(([key,label]) => <label className="pricesFieldOption" key={key}><input type="checkbox" checked={visibleFields.includes(key)} onChange={event => setVisibleFields(previous => event.target.checked ? [...previous,key] : previous.filter(field => field !== key))} />{label}</label>)}
          </div>}
        </div>
        <div className="pricesTableScroll pricesPrimaryTableScroll pricesDesktopComparison">
          <table className="pricesTable pricesPrimaryTable">
            <thead><tr><th>Model</th><th>Description / Variant</th>{visibleFields.map(key => <th key={key}>{({gstRate:"GST",basicPrice:"Basic Price",gstBeforeNdp:"GST before NDP",ndp:"NDP",dealerMargin:"Dealer Margin",handlingCharges:"Handling Charges",totalGst:"Total GST",esp:"ESP",accessoryKitMrp:"Mandatory Primary Accessory Kit (MRP Inclusive GST)",priceStatus:"Price status"})[key]}</th>)}</tr></thead>
            <tbody>
              {pricedRows.map(row => <tr key={row.key}>
                <td data-label="Model"><strong>{row.model}</strong></td><td data-label="Description / Variant" className="priceVariantCell">{row.variant}</td>
                {visibleFields.map(key => <td key={key} data-label={({gstRate:"GST",basicPrice:"Basic Price",gstBeforeNdp:"GST before NDP",ndp:"NDP",dealerMargin:"Dealer Margin",handlingCharges:"Handling Charges",totalGst:"Total GST",esp:"ESP",accessoryKitMrp:"Primary Accessory Kit MRP",priceStatus:"Price status"})[key]}>
                  {key==="gstRate" ? (row.gstRate == null ? "—" : (row.gstRate*100).toFixed(0)+"%") :
                   key==="priceStatus" ? (row.latestChange ? <span className="priceChangeTag">Revised · {dateLabel(row.latestChange.effectiveDate)}</span> : <span className="priceBaselineTag">Baseline</span>) :
                   money(row[key])}
                </td>)}
              </tr>)}
              {!pricedRows.length && <tr><td colSpan={2+visibleFields.length} className="pricesEmptyCell">No variants match these filters.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="pricesMobileGroups">
          {groupedPricedRows.map(group => (
            <section className="pricesMobileGroup" key={group.name}>
              <h3 className="pricesMobileModelHeading">{group.name}<span>{group.rows.length} {group.rows.length === 1 ? "variant" : "variants"}</span></h3>
              <div className="pricesMobileVariantList">
                {group.rows.map(row => (
                  <article className="pricesMobileVariantCard" key={row.key}>
                    <div className="pricesMobileVariantTop">
                      <h4>{row.variant}</h4>
                      {visibleFields.includes("gstRate") && <div className="pricesMobileGst"><span>GST</span><strong>{row.gstRate == null ? "—" : (row.gstRate*100).toFixed(0)+"%"}</strong></div>}
                    </div>
                    <div className="pricesMobileVariantDetails">
                      {visibleFields.filter(key => key !== "gstRate").map(key => (
                        <div className="pricesMobileDetail" key={key}>
                          <span>{({basicPrice:"Basic Price",gstBeforeNdp:"GST before NDP",ndp:"NDP",dealerMargin:"Dealer Margin",handlingCharges:"Handling Charges",totalGst:"Total GST",esp:"ESP",accessoryKitMrp:"Accessory Kit MRP",priceStatus:"Price status"})[key] || key}</span>
                          <strong>{key==="priceStatus" ? (row.latestChange ? "Revised · " + dateLabel(row.latestChange.effectiveDate) : "Baseline") : money(row[key])}</strong>
                        </div>
                      ))}
                      {!visibleFields.some(key => key !== "gstRate") && <span className="pricesMobileNoDetails">No additional fields selected</span>}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
          {!groupedPricedRows.length && <div className="pricesMobileEmpty">No variants match these filters.</div>}
        </div>
      </section>

      )}
      {activeTab === "ladder" && (
      <section className="pricesTableWrap">
        <div className="pricesSectionHeading">
          <h2>Price ladder</h2>
          <span>All amounts in INR · Unchanged prices carry forward</span>
        </div>
        <div className="pricesTableScroll pricesPrimaryTableScroll">
          <table className="pricesTable pricesPrimaryTable">
            <thead>
              <tr>
                <th>Model / Variant</th>
                {priceTimeline.map(date => <th key={date}>Price effective {dateLabel(date)}</th>)}
              </tr>
            </thead>
            <tbody>
              {pricedRows.filter(row => priceTimeline.some(date => timelinePrice(row, date) > 0)).map(row => (
                <tr key={row.key}>
                  <td data-label="Model / Variant" className="priceVariantCell"><strong>{row.model}</strong><br />{row.variant}</td>
                  {priceTimeline.map((date, index) => {
                    const value = timelinePrice(row, date);
                    const previous = index > 0 ? timelinePrice(row, priceTimeline[index - 1]) : null;
                    const difference = value != null && previous != null ? value - previous : 0;
                    return (
                      <td key={date} data-label={"Price effective " + dateLabel(date)} className="priceLadderValue">
                        <strong>{money(value)}</strong>
                        {difference !== 0 && <small className={difference > 0 ? "priceLadderIncrease" : "priceLadderDecrease"}>{difference > 0 ? "Increase " : "Decrease "}{money(Math.abs(difference))}</small>}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {!pricedRows.some(row => priceTimeline.some(date => timelinePrice(row, date) > 0)) && <tr><td colSpan={1 + priceTimeline.length} className="pricesEmptyCell">No priced variants match these filters.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      )}

      <section className="pricesTableWrap pricesChangeRegister">
        <div className="pricesSectionHeading"><h2>Price journey / change register</h2><button type="button" className="secondaryButton" onClick={exportChanges} disabled={!changes.length}>Export change register</button></div>
        {visibleChanges.length ? <div className="pricesTableScroll"><table className="pricesTable">
          <thead><tr><th>Effective from</th><th>Brand</th><th>Model / Variant</th><th>Revised fields</th><th>Notes</th><th></th></tr></thead>
          <tbody>{visibleChanges.map(change => <tr key={change.id}>
            <td>{dateLabel(change.effectiveDate)}{change.effectiveDate > new Date().toISOString().slice(0,10) && <span className="priceChangeTag">Upcoming</span>}</td>
            <td>{change.brand || "Jeep"}</td><td><strong>{change.model}</strong><br />{change.variant}</td>
            <td>{Object.entries(change.prices).map(([key,value]) => <div key={key}>{({basicPrice:"Basic Price",gstRate:"GST",dealerMargin:"Dealer Margin",handlingCharges:"Handling Charges",ndp:"NDP",esp:"ESP",accessoryKitMrp:"Accessory Kit MRP"})[key]}: {money(value)}</div>)}</td>
            <td>{change.note || "—"}</td>
            <td>{change.persisted ? <span className="pricesFormHelp">Recorded</span> : <button type="button" className="textButton" onClick={() => { if (window.confirm("Delete this scheduled change?")) setChanges(previous=>previous.filter(item=>item.id!==change.id)); }}>Delete</button>}</td>
          </tr>)}</tbody>
        </table></div> : <p className="pricesEmptyCell">No price changes match the selected brand, model or variant.</p>}
      </section>

      <p className="pricesStorageNote">Price revisions are stored in the shared product database with effective dates. Earlier browser-only entries remain available in this browser and can be exported.</p>

      {showForm && <div className="pricesModalBackdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setShowForm(false);}}>
        <section className="pricesModal" role="dialog" aria-modal="true" aria-labelledby="price-change-title">
          <div className="pricesModalHeading"><div><div className="eyebrow">EFFECTIVE-DATED UPDATE</div><h2 id="price-change-title">Schedule price change</h2></div><button type="button" className="textButton" onClick={()=>setShowForm(false)}>Close</button></div>
          <form onSubmit={saveChange}>
            <label>Model and variant
              <select required value={variantKey} onChange={event=>setVariantKey(event.target.value)}>
                <option value="">Select variant</option>
                {variants.map(row=><option key={row.key} value={row.key}>{row.model} · {row.variant}</option>)}
              </select>
            </label>
            {selectedVariant && <div className="pricesCurrentReference">Current baseline: GST {selectedVariant.gstRate == null ? "—" : (selectedVariant.gstRate*100).toFixed(0) + "%"} · Dealer Margin {money(selectedVariant.dealerMargin)} · ESP {money(selectedVariant.esp)}</div>}
            <label>Effective from
              <input required type="text" inputMode="numeric" placeholder="DD/MM/YYYY" aria-label="Effective from (DD/MM/YYYY)" value={effectiveDateText} onChange={event=>{ setEffectiveDateText(event.target.value); setEffectiveDate(parseDisplayDate(event.target.value)); }} />
            </label>
            <p className="pricesFormHelp">Fill only the fields that are changing. Blank fields retain the previous effective price.</p>
            <div className="pricesFormGrid">
              <label>GST (%)<input type="number" min="0" max="100" step="0.01" value={gstRate} onChange={event=>setGstRate(event.target.value)} placeholder="No change" /></label>
              <label>Dealer Margin (₹)<input type="number" min="0" step="1" value={dealerMargin} onChange={event=>setDealerMargin(event.target.value)} placeholder="No change" /></label>
              <label>Handling Charges (₹)<input type="number" min="0" step="1" value={handlingCharges} onChange={event=>setHandlingCharges(event.target.value)} placeholder="No change" /></label>
              <label>Basic Price (₹)<input type="number" min="0" step="1" value={basicPrice} onChange={event=>setBasicPrice(event.target.value)} placeholder="No change" /></label>
              <label>NDP (₹)<input type="number" min="0" step="1" value={ndp} onChange={event=>setNdp(event.target.value)} placeholder="No change" /></label>
              <label>ESP (₹)<input type="number" min="0" step="1" value={esp} onChange={event=>setEsp(event.target.value)} placeholder="No change" /></label>
              <label>Accessory Kit MRP (₹)<input type="number" min="0" step="1" value={accessory} onChange={event=>setAccessory(event.target.value)} placeholder="No change" /></label>
            </div>
            <label>Reason / reference (optional)<input value={note} onChange={event=>setNote(event.target.value)} placeholder="e.g. revised price circular reference" /></label>
            {error && <p className="pricesFormError" role="alert">{error}</p>}
            <div className="pricesModalActions"><button type="button" className="secondaryButton" onClick={()=>setShowForm(false)}>Cancel</button><button type="submit" className="primaryButton">Save scheduled change</button></div>
          </form>
        </section>
      </div>}
    </main>
  );
}
