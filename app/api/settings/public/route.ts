import { json, route } from "@/lib/api";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

// Name and logo are shown on the login page, so they are public.
export const GET = route(async () => json(await getSettings()));
