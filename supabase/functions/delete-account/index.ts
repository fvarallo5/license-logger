import { handleDeleteAccount } from "./handle.ts";

Deno.serve((req) => handleDeleteAccount(req));
