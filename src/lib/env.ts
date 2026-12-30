import "server-only";
import { z } from "zod";

// On Vercel, APP_URL can be left out: Vercel provides the production address itself.
const vercelUrl = () => {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return host ? `https://${host}` : undefined;
};

export const env = () =>
  z
    .object({ SUPABASE_URL: z.url(), SUPABASE_PUBLISHABLE_KEY: z.string().min(1), APP_URL: z.url() })
    .parse({ ...process.env, APP_URL: process.env.APP_URL || vercelUrl() });
