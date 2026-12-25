import { supabase } from "./supabase";

export const PRODUCT_BRANDS = ["Jeep", "Citroën"];
export const PRODUCT_STATUSES = ["Upcoming", "Active", "Discontinued"];

export async function loadProductMaster() {
  const [modelsResult, variantsResult] = await Promise.all([
    supabase.from("sales_cockpit_product_models").select("id,brand,model_name,segment,planned_launch_date,actual_launch_date,status,notes").order("brand").order("model_name"),
    supabase.from("sales_cockpit_product_variants").select("id,model_id,variant_name,fuel_type,transmission,powertrain,seating_capacity,planned_launch_date,actual_launch_date,status,notes").order("variant_name"),
  ]);
  if (modelsResult.error) throw modelsResult.error;
  if (variantsResult.error) throw variantsResult.error;
  return { models: modelsResult.data || [], variants: variantsResult.data || [] };
}

export function groupModelsByBrand(models, includeDiscontinued = true) {
  return Object.fromEntries(PRODUCT_BRANDS.map(brand => [
    brand,
    (models || []).filter(item => item.brand === brand && (includeDiscontinued || item.status !== "Discontinued")).map(item => item.model_name),
  ]));
}
