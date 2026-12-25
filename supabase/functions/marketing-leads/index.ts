import { handleMarketingLead } from "./handle.ts";

Deno.serve((req) => handleMarketingLead(req));
