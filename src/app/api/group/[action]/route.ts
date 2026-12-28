import { NextRequest, NextResponse } from "next/server";
import { GroupError, groupStore } from "@/server/groupStore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BODY = 8_000;

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** One endpoint per action. The pass travels in a header, never in the address. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) throw new GroupError("too_big", "That request was too large.", 413);
    const parsed: unknown = text ? JSON.parse(text) : {};
    const body = (parsed && typeof parsed === "object" ? parsed : {}) as Record<string, unknown>;
    const token = request.headers.get("x-group-pass") ?? "";
    const sharingHeader = request.headers.get("x-sharing");
    const sharing = sharingHeader == null ? undefined : sharingHeader === "1";
    // The host's proxy appends the real address last; anything before it can be made up by the caller.
    const caller = request.headers.get("x-forwarded-for")?.split(",").pop()?.trim() || "local";
    const store = groupStore();

    switch (action) {
      case "create": return reply(store.create(body.profile, body.groupName, body.region, body.durationHours));
      case "preview": return reply({ preview: store.preview(body.code, caller) });
      case "join": return reply(store.join(body.code, body.profile, body.role, caller, token));
      case "state": return reply(store.state(token, sharing));
      case "location": store.updateLocation(token, body, sharing); return reply({ ok: true });
      case "sharing": store.setSharing(token, body.enabled); return reply({ ok: true });
      case "privacy": store.setPrivacy(token, body.metres); return reply({ ok: true });
      case "leave": store.leave(token); return reply({ ok: true });
      case "remove": store.remove(token, body.userId); return reply({ ok: true });
      case "end": store.end(token); return reply({ ok: true });
      case "meeting": store.setMeetingPoint(token, body.poiId); return reply({ ok: true });
      case "summary": store.submitSummary(token, body); return reply({ ok: true });
      case "leaderboard": return reply({ rows: store.leaderboard(token) });
      case "feedback": console.log("FEEDBACK", JSON.stringify(store.submitFeedback(token, body))); return reply({ ok: true });
      default: return reply({ error: "not_found" }, 404);
    }
  } catch (error) {
    if (error instanceof GroupError) return reply({ error: error.code, message: error.message }, error.status);
    if (error instanceof SyntaxError) return reply({ error: "bad_request" }, 400);
    console.error("group api failed", action, error);
    return reply({ error: "server_error", message: "Something went wrong. Try again." }, 500);
  }
}
