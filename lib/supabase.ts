import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL ||
  "https://cmlewbfricsklzncddnc.supabase.co";

const SUPABASE_ANON_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNtbGV3YmZyaWNza2x6bmNkZG5jIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODAzODYxMzgsImV4cCI6MjA5NTk2MjEzOH0.L-4XnbxKRlrOMGMZHGskmvFMbKUsOC90BQi_L8N5-n4";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
});

export function getSupabaseClient() {
  return supabase;
}
