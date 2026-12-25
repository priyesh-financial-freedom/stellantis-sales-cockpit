"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import CockpitNavigation from "../../components/CockpitNavigation";
import { supabase } from "../../lib/supabase";
import { loadProductMaster, PRODUCT_BRANDS, PRODUCT_STATUSES } from "../../lib/productMaster";

const blankModel = { brand: "Jeep", model_name: "", segment: "", planned_launch_date: "", actual_launch_date: "", status: "Upcoming", notes: "" };
const blankVariant = { model_id: "", variant_name: "", fuel_type: "", transmission: "", powertrain: "", seating_capacity: "", planned_launch_date: "", actual_launch_date: "", status: "Upcoming", notes: "" };
const displayDate = value => value ? new Date(value + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";

export default function ProductMasterPage() {
  const [models, setModels] = useState([]);
  const [variants, setVariants] = useState([]);
  const [modelForm, setModelForm] = useState(blankModel);
  const [variantForm, setVariantForm] = useState(blankVariant);
  const [selectedBrand, setSelectedBrand] = useState("Jeep");
  const [selectedModel, setSelectedModel] = useState("All");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const data = await loadProductMaster();
      setModels(data.models);
      setVariants(data.variants);
      setVariantForm(current => ({ ...current, model_id: current.model_id || data.models.find(item => item.brand === selectedBrand)?.id || "" }));
    } catch (err) { setError(err.message || "Unable to load product master."); }
    finally { setLoading(false); }
  }, [selectedBrand]);

  useEffect(() => { refresh(); }, [refresh]);

  const brandModels = useMemo(() => models.filter(item => item.brand === selectedBrand), [models, selectedBrand]);
  const visibleModels = useMemo(() => models.filter(item => item.brand === selectedBrand && (selectedModel === "All" || item.id === selectedModel)), [models, selectedBrand, selectedModel]);
  const visibleVariants = useMemo(() => variants.filter(item => visibleModels.some(model => model.id === item.model_id)), [variants, visibleModels]);

  async function addModel(event) {
    event.preventDefault(); setSaving(true); setError(""); setMessage("");
    const payload = { ...modelForm, model_name: modelForm.model_name.trim(), segment: modelForm.segment.trim() || null, planned_launch_date: modelForm.planned_launch_date || null, actual_launch_date: modelForm.actual_launch_date || null, notes: modelForm.notes.trim() || null, updated_at: new Date().toISOString() };
    if (!payload.model_name) { setError("Enter a model name."); setSaving(false); return; }
    const { error: saveError } = await supabase.from("sales_cockpit_product_models").insert(payload);
    if (saveError) setError(saveError.code === "23505" ? "This model already exists for the selected brand." : saveError.message);
    else { setMessage(payload.brand + " " + payload.model_name + " added to the product master."); setModelForm({ ...blankModel, brand: selectedBrand }); await refresh(); }
    setSaving(false);
  }

  async function addVariant(event) {
    event.preventDefault(); setSaving(true); setError(""); setMessage("");
    const payload = { ...variantForm, variant_name: variantForm.variant_name.trim(), fuel_type: variantForm.fuel_type || null, transmission: variantForm.transmission || null, powertrain: variantForm.powertrain.trim() || null, seating_capacity: variantForm.seating_capacity ? Number(variantForm.seating_capacity) : null, planned_launch_date: variantForm.planned_launch_date || null, actual_launch_date: variantForm.actual_launch_date || null, notes: variantForm.notes.trim() || null, updated_at: new Date().toISOString() };
    if (!payload.model_id || !payload.variant_name) { setError("Select a model and enter a variant name."); setSaving(false); return; }
    const { error: saveError } = await supabase.from("sales_cockpit_product_variants").insert(payload);
    if (saveError) setError(saveError.code === "23505" ? "This variant already exists under the selected model." : saveError.message);
    else { setMessage("Variant " + payload.variant_name + " added. It is now available for future sales entries."); setVariantForm({ ...blankVariant, model_id: payload.model_id }); await refresh(); }
    setSaving(false);
  }

  async function updateStatus(table, id, status) {
    setError(""); setMessage("");
    const { error: saveError } = await supabase.from(table).update({ status, updated_at: new Date().toISOString() }).eq("id", id);
    if (saveError) setError(saveError.message); else { setMessage("Status updated to " + status + ". Historical records are retained."); await refresh(); }
  }

  return <main className="cockpit productMasterPage">
    <header className="header"><div><div className="eyebrow">STELLANTIS INDIA · PRODUCT INTELLIGENCE</div><h1>Model &amp; Variant Master</h1><p className="subtitle">Manage the Jeep and Citroën product catalogue, including upcoming launches.</p></div><div className="headerStatus"><span className="statusDot" />{loading ? "Loading catalogue" : models.length + " models · " + variants.length + " variants"}</div></header>
    <CockpitNavigation active="/product-master" />
    {message && <div className="infoBanner" role="status">{message}</div>}{error && <div className="errorBanner" role="alert">{error}</div>}
    <section className="productMasterForms">
      <form className="productMasterForm" onSubmit={addModel}>
        <div className="sectionHeading"><div><h2>Add a model</h2><p>Create a new model before launch or when it becomes available.</p></div></div>
        <label>Brand<select value={modelForm.brand} onChange={e => setModelForm(v => ({ ...v, brand: e.target.value }))}>{PRODUCT_BRANDS.map(item => <option key={item}>{item}</option>)}</select></label>
        <label>Model name<input required value={modelForm.model_name} onChange={e => setModelForm(v => ({ ...v, model_name: e.target.value }))} placeholder="Enter model name" /></label>
        <label>Segment<input value={modelForm.segment} onChange={e => setModelForm(v => ({ ...v, segment: e.target.value }))} placeholder="e.g. B-SUV" /></label>
        <div className="productMasterDateGrid"><label>Planned launch<input type="date" value={modelForm.planned_launch_date} onChange={e => setModelForm(v => ({ ...v, planned_launch_date: e.target.value }))} /></label><label>Actual launch<input type="date" value={modelForm.actual_launch_date} onChange={e => setModelForm(v => ({ ...v, actual_launch_date: e.target.value }))} /></label></div>
        <label>Status<select value={modelForm.status} onChange={e => setModelForm(v => ({ ...v, status: e.target.value }))}>{PRODUCT_STATUSES.map(item => <option key={item}>{item}</option>)}</select></label>
        <label>Notes<textarea rows={2} value={modelForm.notes} onChange={e => setModelForm(v => ({ ...v, notes: e.target.value }))} placeholder="Optional launch or product notes" /></label>
        <button className="primaryButton" disabled={saving}>{saving ? "Saving…" : "Add model"}</button>
      </form>
      <form className="productMasterForm" onSubmit={addVariant}>
        <div className="sectionHeading"><div><h2>Add a variant</h2><p>Add a trim or powertrain under an existing model.</p></div></div>
        <label>Brand<select value={selectedBrand} onChange={e => { const brand = e.target.value; setSelectedBrand(brand); setSelectedModel("All"); setVariantForm(v => ({ ...v, model_id: models.find(item => item.brand === brand)?.id || "" })); }}><option>Jeep</option><option>Citroën</option></select></label>
        <label>Model<select required value={variantForm.model_id} onChange={e => setVariantForm(v => ({ ...v, model_id: e.target.value }))}><option value="">Select model</option>{brandModels.map(item => <option key={item.id} value={item.id}>{item.model_name}</option>)}</select></label>
        <label>Variant name<input required value={variantForm.variant_name} onChange={e => setVariantForm(v => ({ ...v, variant_name: e.target.value }))} placeholder="Enter variant name" /></label>
        <div className="productMasterDateGrid"><label>Fuel type<select value={variantForm.fuel_type} onChange={e => setVariantForm(v => ({ ...v, fuel_type: e.target.value }))}><option value="">Not specified</option>{["Petrol","Diesel","Electric","Hybrid","CNG"].map(x => <option key={x}>{x}</option>)}</select></label><label>Transmission<select value={variantForm.transmission} onChange={e => setVariantForm(v => ({ ...v, transmission: e.target.value }))}><option value="">Not specified</option>{["Manual","Automatic","DCT","CVT","Single-speed"].map(x => <option key={x}>{x}</option>)}</select></label></div>
        <label>Powertrain / engine<input value={variantForm.powertrain} onChange={e => setVariantForm(v => ({ ...v, powertrain: e.target.value }))} placeholder="e.g. 1.2L Turbo Petrol" /></label>
        <div className="productMasterDateGrid"><label>Seats<input type="number" min="1" max="12" value={variantForm.seating_capacity} onChange={e => setVariantForm(v => ({ ...v, seating_capacity: e.target.value }))} placeholder="5" /></label><label>Status<select value={variantForm.status} onChange={e => setVariantForm(v => ({ ...v, status: e.target.value }))}>{PRODUCT_STATUSES.map(item => <option key={item}>{item}</option>)}</select></label></div>
        <div className="productMasterDateGrid"><label>Planned launch<input type="date" value={variantForm.planned_launch_date} onChange={e => setVariantForm(v => ({ ...v, planned_launch_date: e.target.value }))} /></label><label>Actual launch<input type="date" value={variantForm.actual_launch_date} onChange={e => setVariantForm(v => ({ ...v, actual_launch_date: e.target.value }))} /></label></div>
        <label>Notes<textarea rows={2} value={variantForm.notes} onChange={e => setVariantForm(v => ({ ...v, notes: e.target.value }))} placeholder="Optional variant notes" /></label>
        <button className="primaryButton" disabled={saving || !brandModels.length}>{saving ? "Saving…" : "Add variant"}</button>
      </form>
    </section>
    <section className="productMasterList">
      <div className="sectionHeading"><div><h2>Product catalogue</h2><p>Discontinued products remain in the master for historical reporting.</p></div><div className="productMasterFilters"><select value={selectedBrand} onChange={e => { setSelectedBrand(e.target.value); setSelectedModel("All"); }}><option>Jeep</option><option>Citroën</option></select><select value={selectedModel} onChange={e => setSelectedModel(e.target.value)}><option value="All">All models</option>{brandModels.map(item => <option key={item.id} value={item.id}>{item.model_name}</option>)}</select></div></div>
      {loading ? <div className="emptyState">Loading product catalogue…</div> : visibleModels.map(model => <article className="productMasterModel" key={model.id}><div className="productMasterModelHead"><div><h3>{model.model_name}</h3><p>{model.brand}{model.segment ? " · " + model.segment : ""} · Launch {displayDate(model.actual_launch_date || model.planned_launch_date)}</p></div><select aria-label={"Status for " + model.model_name} value={model.status} onChange={e => updateStatus("sales_cockpit_product_models", model.id, e.target.value)}>{PRODUCT_STATUSES.map(item => <option key={item}>{item}</option>)}</select></div>
        <div className="productMasterVariantRows">{visibleVariants.filter(item => item.model_id === model.id).map(variant => <div className="productMasterVariantRow" key={variant.id}><div><strong>{variant.variant_name}</strong><small>{[variant.fuel_type, variant.transmission, variant.powertrain, variant.seating_capacity ? variant.seating_capacity + " seats" : ""].filter(Boolean).join(" · ") || "Specifications not entered"}</small></div><span>{displayDate(variant.actual_launch_date || variant.planned_launch_date)}</span><select aria-label={"Status for " + variant.variant_name} value={variant.status} onChange={e => updateStatus("sales_cockpit_product_variants", variant.id, e.target.value)}>{PRODUCT_STATUSES.map(item => <option key={item}>{item}</option>)}</select></div>)}{!visibleVariants.some(item => item.model_id === model.id) && <p className="mutedText">No variants added yet.</p>}</div>
      </article>)}
    </section>
    <footer className="appFooter">Stellantis Sales Cockpit · Product master IDs are stable; changing status does not delete sales or price history.</footer>
  </main>;
}
