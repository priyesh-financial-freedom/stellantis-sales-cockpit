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

function monthLabel(value) {
  return new Date(value + "T00:00:00").toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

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
      .select("checkpoint_key,is_done,notes")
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
      else query = query.gte(item.key === "industry_model" ? "sales_month" : "sales_period", monthDate.start)
        .lt(item.key === "industry_model" ? "sales_month" : "sales_period", monthDate.end);
      const result = await query;
      return [item.key, result.count ?? 0, result.error?.message || ""];
    }));
    setCounts(Object.fromEntries(results.map(([key, count, issue]) => [key, { count, issue }])));
    const countErrors = results.filter(([, , issue]) => issue);
    if (countErrors.length) setError("Some source tables could not be checked: " + countErrors.map(([key, , issue]) => key + ": " + issue).join(" · "));
    setLoading(false);
  }

  useEffect(() => { load(); }, [month]);

  async function toggle(item, checked) {
    setSaving(item.key);
    setError("");
    const { error: saveError } = await supabase.from("sales_cockpit_monthly_checkpoints").upsert({
      month_start: month,
      checkpoint_key: item.key,
      is_done: checked,
      updated_at: new Date().toISOString(),
    }, { onConflict: "month_start,checkpoint_key" });
    if (saveError) setError("Could not save checkpoint: " + saveError.message);
    else setCheckpoints(current => ({ ...current, [item.key]: { ...(current[item.key] || {}), is_done: checked } }));
    setSaving("");
  }

  const done = ITEMS.filter(item => checkpoints[item.key]?.is_done).length;
  const percent = Math.round(done / ITEMS.length * 100);

  return (
    <section className="monthlyTracker">
      <div className="monthlyTrackerHeading">
        <div>
          <div className="eyebrow">MONTH-END CONTROL</div>
          <h2>Monthly Data Update Tracker</h2>
          <p className="subtitle">A checklist of the recurring inputs required to keep the sales cockpit complete.</p>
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
          <thead><tr><th>Monthly data point</th><th>Records detected</th><th>Checkpoint</th></tr></thead>
          <tbody>
            {ITEMS.map(item => {
              const checkpoint = checkpoints[item.key];
              const count = counts[item.key]?.count;
              return <tr key={item.key}>
                <td><strong>{item.label}</strong>{checkpoint?.notes && month === "2026-11-01" && <small>{checkpoint.notes}</small>}</td>
                <td>{loading ? "Checking…" : counts[item.key]?.issue ? "Unavailable" : (count ?? 0).toLocaleString("en-IN")}</td>
                <td>
                  <label className={"monthlyTrackerCheck " + (checkpoint?.is_done ? "isDone" : "")}>
                    <input type="checkbox" checked={!!checkpoint?.is_done} disabled={loading || saving === item.key} onChange={event => toggle(item, event.target.checked)} />
                    <span>{saving === item.key ? "Saving…" : checkpoint?.is_done ? "Done" : "Not done"}</span>
                  </label>
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
      <p className="monthlyTrackerFootnote">Record counts are detected from the source tables. Mark Done only after checking that the month's data is complete and reconciled. A record count alone does not certify completeness.</p>
    </section>
  );
}
