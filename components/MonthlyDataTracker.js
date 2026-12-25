"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";

const ITEMS = [
  { key: "brand_monthly_bookings", label: "Jeep & Citroën monthly bookings", table: "sales_cockpit_brand_monthly_bookings", kind: "month", initialExpected: 2 },
  { key: "jeep_citroen_model_monthly", label: "Jeep & Citroën model-wise retail and wholesale", table: "sales_cockpit_model_monthly", kind: "month" },
  { key: "variant_monthly", label: "Variant-wise retail and wholesale", table: "sales_cockpit_variant_monthly", kind: "month" },
  { key: "daily_sales", label: "Daily bookings, retail, wholesale and test drives", table: "sales_cockpit_daily", kind: "date", initialExpected: 30 },
  { key: "monthly_rto", label: "Monthly RTO registrations", table: "sales_cockpit_monthly_rto", kind: "month" },
  { key: "industry_segment", label: "Industry segment-wise TIV", table: "industry_segment_history_v2", kind: "period" },
  { key: "industry_model", label: "Industry model-wise data", table: "industry_model_monthly", kind: "period" },
  { key: "industry_manufacturer", label: "Industry manufacturer-wise data", table: "industry_manufacturer_history_v2", kind: "period" },
];

export default function MonthlyDataTracker() {
  const [month, setMonth] = useState("2026-11-01");
  const [checkpoints, setCheckpoints] = useState({});
  const [counts, setCounts] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");

  const monthDate = useMemo(() => {
    const [year, m] = month.split("-").map(Number);
    return { year, m, start: month, end: new Date(Date.UTC(year, m, 1)).toISOString().slice(0, 10) };
  }, [month]);

  async function load() {
    setLoading(true);
    setError("");
    const { data, error: checkpointError } = await supabase
      .from("sales_cockpit_monthly_checkpoints")
      .select("checkpoint_key,is_done,notes,expected_count,accepted_count")
      .eq("month_start", month);
    if (checkpointError) {
      setError("Monthly tracker could not load: " + checkpointError.message);
      setLoading(false);
      return;
    }
    const statusMap = Object.fromEntries((data || []).map(row => [row.checkpoint_key, row]));
    setCheckpoints(statusMap);

    const results = await Promise.all(ITEMS.map(async item => {
      let query = supabase.from(item.table).select("*", { count: "exact", head: true });
      if (item.kind === "month") query = query.eq("sales_year", monthDate.year).eq("sales_month", monthDate.m);
      else if (item.kind === "date") query = query.gte("sales_date", monthDate.start).lt("sales_date", monthDate.end);
      else {
        const periodColumn = item.key === "industry_model" ? "sales_month" : "sales_period";
        query = query.gte(periodColumn, monthDate.start).lt(periodColumn, monthDate.end);
      }
      const result = await query;
      return [item.key, result.count ?? 0, result.error?.message || ""];
    }));
    setCounts(Object.fromEntries(results.map(([key, count, issue]) => [key, { count, issue }])));
    const countErrors = results.filter(([, , issue]) => issue);
    if (countErrors.length) setError("Some source tables could not be checked: " + countErrors.map(([key, , issue]) => key + ": " + issue).join(" · "));
    setLoading(false);
  }

  useEffect(() => { load(); }, [month]);

  async function saveField(item, field, value) {
    setSaving(item.key);
    setError("");
    const existing = checkpoints[item.key] || {};
    const payload = {
      month_start: month,
      checkpoint_key: item.key,
      expected_count: field === "expected_count" ? value : (existing.expected_count ?? item.initialExpected ?? null),
      accepted_count: field === "accepted_count" ? value : (existing.accepted_count ?? 0),
      updated_at: new Date().toISOString(),
    };
    const expected = payload.expected_count;
    const received = counts[item.key]?.count ?? 0;
    payload.is_done = Number.isInteger(expected) && expected >= 0 && received >= expected && payload.accepted_count >= expected;
    const { data, error: saveError } = await supabase.from("sales_cockpit_monthly_checkpoints")
      .upsert(payload, { onConflict: "month_start,checkpoint_key" }).select("checkpoint_key,is_done,notes,expected_count,accepted_count").single();
    if (saveError) setError("Could not save monthly target: " + saveError.message);
    else setCheckpoints(current => ({ ...current, [item.key]: data }));
    setSaving("");
  }

  const done = ITEMS.filter(item => {
    const row = checkpoints[item.key];
    const expected = row?.expected_count ?? item.initialExpected;
    const received = counts[item.key]?.count ?? 0;
    return Number.isInteger(expected) && received >= expected && (row?.accepted_count ?? 0) >= expected;
  }).length;
  const percent = Math.round(done / ITEMS.length * 100);

  return (
    <section className="monthlyTracker">
      <div className="monthlyTrackerHeading">
        <div>
          <div className="eyebrow">MONTH-END CONTROL</div>
          <h2>Monthly Data Update Tracker</h2>
          <p className="subtitle">Expected vs received vs accepted monthly inputs.</p>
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
          <thead><tr><th>Monthly data point</th><th>Expected</th><th>Received</th><th>Accepted</th><th>Checkpoint</th></tr></thead>
          <tbody>
            {ITEMS.map(item => {
              const row = checkpoints[item.key] || {};
              const expected = row.expected_count ?? item.initialExpected ?? "";
              const received = counts[item.key]?.count;
              const accepted = row.accepted_count ?? 0;
              const complete = Number.isInteger(expected) && received != null && received >= expected && accepted >= expected;
              return <tr key={item.key}>
                <td><strong>{item.label}</strong>{row.notes && month === "2026-11-01" && <small>{row.notes}</small>}</td>
                <td><input className="monthlyTrackerNumber" aria-label={item.label + " expected"} type="number" min="0" step="1" value={expected} disabled={loading || saving === item.key} placeholder="Set target" onChange={event => {
                  const value = event.target.value === "" ? null : Math.max(0, Math.floor(Number(event.target.value)));
                  setCheckpoints(current => ({ ...current, [item.key]: { ...(current[item.key] || {}), expected_count: value } }));
                }} onBlur={event => saveField(item, "expected_count", event.target.value === "" ? null : Math.max(0, Math.floor(Number(event.target.value))))} /></td>
                <td>{loading ? "Checking…" : counts[item.key]?.issue ? "Unavailable" : (received ?? 0).toLocaleString("en-IN")}</td>
                <td><input className="monthlyTrackerNumber" aria-label={item.label + " accepted"} type="number" min="0" step="1" max={received ?? undefined} value={accepted} disabled={loading || saving === item.key} onChange={event => {
                  const value = event.target.value === "" ? 0 : Math.max(0, Math.floor(Number(event.target.value)));
                  setCheckpoints(current => ({ ...current, [item.key]: { ...(current[item.key] || {}), accepted_count: value } }));
                }} onBlur={event => saveField(item, "accepted_count", Math.min(received ?? 0, Math.max(0, Math.floor(Number(event.target.value) || 0)) ))} /></td>
                <td><span className={"monthlyTrackerStatus " + (complete ? "isDone" : "")}>{saving === item.key ? "Saving…" : complete ? "Done" : "Not done"}</span></td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
      <p className="monthlyTrackerFootnote">Received is counted automatically from source records. Enter the expected quantity and the number accepted after validation. A checkpoint becomes Done only when received and accepted both meet the expected quantity. Set a target appropriate to the data category; do not assume a record count alone means completeness.</p>
    </section>
  );
}
