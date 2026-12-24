import { createClient } from "@supabase/supabase-js";

const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
const supabaseServiceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

console.log("SUPABASE_URL_CHECK:", JSON.stringify(supabaseUrl));

export const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);