import { supabaseConfig, unsubscribe } from "@/lib/supabase";

// One-click unsubscribe (RFC 8058). Mail clients POST here from the
// List-Unsubscribe header, so a GET from a link scanner changes nothing.
export async function POST(request: Request) {
  const config = supabaseConfig();
  const token = new URL(request.url).searchParams.get("token") ?? "";
  if (!config) {
    return new Response("Unsubscribe is not available.", { status: 503 });
  }
  try {
    const found = await unsubscribe(config, token);
    return new Response(found ? "Unsubscribed." : "Unknown link.", {
      status: found ? 200 : 404,
    });
  } catch {
    return new Response("Try again.", { status: 500 });
  }
}
