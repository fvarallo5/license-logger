import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createMockClient } from "../demo/mockClient";
import { t } from "../l10n/t";
import type { Database } from "./database.types";

export type AppSupabase = SupabaseClient<Database>;

export const isDemo = import.meta.env.VITE_DEMO === "1";
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const configError =
  !isDemo && (!url || !key)
    ? t("app.error.notConfigured")
    : !isDemo && key && /service_role|^sb_secret_/.test(key)
      ? t("app.error.secretKey")
      : null;

export const supabase: AppSupabase = isDemo
  ? createMockClient()
  : createClient<Database>(url ?? "http://invalid.local", key ?? "missing", {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
