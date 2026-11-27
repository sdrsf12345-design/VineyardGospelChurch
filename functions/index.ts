import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { serveSite } from "./adapter.mjs";
import { handleChurchApp } from "./handler.mjs";
import { storage } from './_qoder/storage.mjs';

Deno.serve(serveSite((context) => handleChurchApp({ ...context, storage }), {
  createClient,
  env: (name: string) => Deno.env.get(name),
}));
