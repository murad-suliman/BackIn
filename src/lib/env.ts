import "server-only";
import { z } from "zod";

export const env = () =>
  z
    .object({ SUPABASE_URL: z.url(), SUPABASE_PUBLISHABLE_KEY: z.string().min(1), APP_URL: z.url() })
    .parse(process.env);
