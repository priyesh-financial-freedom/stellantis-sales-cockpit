"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";

const ITEMS = [
  { key: "brand_monthly_bookings", label: "Jeep & Citroën monthly bookings", table: "sales_cockpit_brand_monthly_bookings", kind: "month" },
  { key: "jeep_citroen_model_monthly", label: "Jeep & Citroën model-wise retail and wholesale", table: "sales_cockpit_model_monthly", kind: "month" },
  { key: "variant_monthly", label: "Variant-wise retail and wholesale", table: "sales_cockpit_variant_monthly", kind: "month" },
  { key: "daily_sales", label: "Daily bookings, retail, wholesale and test drives", table: "sales_cockpit_daily", kind: "date" },
  { key: "monthly_rto", label: "Monthly RTO registrations", table: "sales_cockpit_monthly_rto", kind: "month" },
  { key: "industry_segment", label: "Industry segment-wise TIV", table: "industry_segment_history_v2", kind: "period" },
  { key: "industry_model", label: "Industry model-wise data", table: "industry_model_monthly", kind: "period" },
  { key: "industry_manufacturer", label: "Industry manufacturer-wise data", table: "industry_manufacturer_history_v2", kind: "period" },
];

async function recordCount(item, year, monthNumber) {
  const start = year + "-" + String(monthNumber).padStart(2, "0") + "-01";
  const end = new Date(Date.UTC(year, monthNumber, 1)).toISOString().slice(0, 10);
  let query = supabase.from(item.table).select("*", { count: "exact", head: true });
  if (item.kind === "month") query = query.eq("sales_year", year).eq("sales_month", monthNumber);
  else if (item.kind === "date") query = query.gte("sales_date", start).lt("sales_date", end);
  else {
    const periodColumn = item.key === "industry_model" ? "sales_month" : "sales_period";
    query = query.gte(periodColumn, start).lt(periodColumn, end);
  }
  const result = await query;
  return { count: result.count ?? 0, issue: result.error?.message || "" };
}

export default function MonthlyDataTracker() {
  const [month, setMonth] = useState("2026-11-01");
  const [checkpoints, setCheckpoints] = useState({});
  const [counts, setCounts] = useState({});
  const [benchmarks, setBenchmarks] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");

  const monthDate = useMemo(() => {
    const [year, m] = month.split("-").map(Number);
    return { year, m };
  }, [month]);

  async function load() {
    setLoading(true);
    setError("");
    const { data, error: checkpointError } = await supabase
      .from("sales_cockpit_monthly_checkpoints")
      .select("checkpoint_key,is_done,notes,expected_count")
      .eq("month_start", month);
    if (checkpointError) {
      setError("Monthly tracker could not load: " + checkpointError.message);
      setLoading(false);
      return;
    }
    const statusMap = Object.fromEntries((data || []).map(row => [row.checkpoint_key, row]));
    setCheckpoints(statusMap);

    const [currentResults, benchmarkResults] = await Promise.all([
      Promise.all(ITEMS.map(item => recordCount(item, monthDate.year, monthDate.m))),
      Promise.all(ITEMS.map(item => recordCount(item, 2026, 10))),
    ]);
    const currentMap = Object.fromEntries(ITEMS.map((item, index) => [item.key, currentResults[index]]));
    const benchmarkMap = Object.fromEntries(ITEMS.map((item, index) => [item.key, benchmarkResults[index]]));
    setCounts(currentMap);
    setBenchmarks(benchmarkMap);
    const issues = [...currentResults, ...benchmarkResults].filter(result => result.issue);
    if (issues.length) setError("Some source tables could not be checked: " + issues.map(result => result.issue).join(" · "));
    setLoading(false);
  }

  useEffect(() => { load(); }, [month]);

  function expectedFor(item) {
    const saved = checkpoints[item.key]?.expected_count;
    return saved !== null && saved !== undefined ? saved : benchmarks[item.key]?.count ?? "";
  }

  async function saveExpected(item, value) {
    setSaving(item.key);
    setError("");
    const expected = value === "" ? null : Math.max(0, Math.floor(Number(value)));
    const received = counts[item.key]?.count ?? 0;
    const { data, error: saveError } = await supabase.from("sales_cockpit_monthly_checkpoints")
      .upsert({
        month_start: month,
        checkpoint_key: item.key,
        expected_count: expected,
        is_done: expected !== null && received === expected,
        updated_at: new Date().toISOString(),
      }, { onConflict: "month_start,checkpoint_key" })
      .select("checkpoint_key,is_done,notes,expected_count").single();
    if (saveError) setError("Could not save expected quantity: " + saveError.message);
    else setCheckpoints(current => ({ ...current, [item.key]: data }));
    setSaving("");
  }

  const done = ITEMS.filter(item => {
    const expected = expectedFor(item);
    const received = counts[item.key]?.count;
    return expected !== "" && received != null && received === expected;
  }).length;
  const percent = Math.round(done / ITEMS.length * 100);

  return (
    <section className="monthlyTracker">
      <div className="monthlyTrackerHeading">
        <div>
          <div className="eyebrow">MONTH-END CONTROL</div>
          <h2>Monthly Data Update Tracker</h2>
          <p className="subtitle">Expected quantities are benchmarked against October 2026 and can be changed for an individual month.</p>
        </div>
        <div className="monthlyTrackerControls">
          <label htmlFor="tracker-month">Month</label>
          <input id="tracker-month" type="month" value={month.slice(0, 7)} onChange={event => setMonth(event.target.value + "-01")} />
        </div>
      </div>
      <div className="monthlyTrackerProgress">
        <div><strong>{done} of {ITEMS.length} completed</strong><span>{percent}%</span></div>
        <div className="monthlyTrackerProgressTrack"><span style={{ width: percent + "%" }} /></div>
      </div>
      {error && <div className="errorBanner">{error}</div>}
      <div className="monthlyTrackerTableWrap">
        <table className="monthlyTrackerTable">
          <thead><tr><th>Monthly data point</th><th>Expected (Oct benchmark)</th><th>Received</th><th>Checkpoint</th></tr></thead>
          <tbody>
            {ITEMS.map(item => {
              const expected = expectedFor(item);
              const received = counts[item.key]?.count;
              const complete = expected !== "" && received != null && received === expected;
              const mismatch = expected !== "" && received != null && received > expected;
              return <tr key={item.key}>
                <td><strong>{item.label}</strong>{checkpoints[item.key]?.notes && month === "2026-11-01" && <small>{checkpoints[item.key].notes}</small>}</td>
                <td><input className="monthlyTrackerNumber" aria-label={item.label + " expected"} type="number" min="0" step="1" value={expected} disabled={loading || saving === item.key} onChange={event => {
                  const value = event.target.value === "" ? "" : Math.max(0, Math.floor(Number(event.target.value)));
                  setCheckpoints(current => ({ ...current, [item.key]: { ...(current[item.key] || {}), expected_count: value === "" ? null : value } }));
                }} onBlur={event => saveExpected(item, event.target.value)} /></td>
                <td>{loading ? "Checking…" : counts[item.key]?.issue ? "Unavailable" : (received ?? 0).toLocaleString("en-IN")}</td>
                <td><span className={"monthlyTrackerStatus " + (complete ? "isDone" : "")}>{saving === item.key ? "Saving…" : complete ? "Done" : mismatch ? "Mismatch" : "Not done"}</span></td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
      <p className="monthlyTrackerFootnote">Received is counted automatically from source records. Expected defaults to the corresponding October 2026 record count for every month. Change an expected quantity when the reporting requirement changes; the override is saved for that month only. Done means Received exactly matches Expected.</p>
    </section>
  );
}
