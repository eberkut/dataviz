import type { APIRoute } from "astro";
import raw from "../../.prepared/build.json?raw";

export const GET: APIRoute = () =>
  new Response(raw, { headers: { "Content-Type": "application/json" } });
