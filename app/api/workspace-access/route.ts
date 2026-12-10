import { requireViewer } from "@/lib/access";
import { errorResponse } from "@/lib/errors";

export async function GET(request: Request) {
  try {
    await requireViewer(request);
    return new Response(null, { status: 204, headers: { "cache-control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}
