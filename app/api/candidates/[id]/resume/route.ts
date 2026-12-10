import { requireViewer } from "@/lib/access";
import { resumeDetails } from "@/lib/candidates";
import { errorResponse } from "@/lib/errors";
import { idSchema } from "@/lib/schemas/candidate";

export const maxDuration = 180;
type Context = { params: Promise<{ id: string }> };

/** Reads the candidate's resume again and returns its details without saving them. */
export async function POST(request: Request, { params }: Context) {
  try {
    await requireViewer(request);
    return Response.json(await resumeDetails(idSchema.parse((await params).id)), { headers: { "cache-control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
