import { requireViewer } from "@/lib/access";
import { decideCandidate } from "@/lib/candidates";
import { errorResponse, readJson } from "@/lib/errors";
import { candidateDecision, idSchema } from "@/lib/schemas/candidate";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const viewer = await requireViewer(request);
    const id = idSchema.parse((await params).id);
    const { status, expectedUpdatedAt } = await readJson(request, candidateDecision);
    return Response.json(await decideCandidate(id, status, expectedUpdatedAt, viewer.email));
  } catch (error) { return errorResponse(error); }
}
