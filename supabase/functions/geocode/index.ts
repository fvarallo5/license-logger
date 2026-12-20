import { handleGeocode } from "./handle.ts";

Deno.serve((req) => handleGeocode(req));
