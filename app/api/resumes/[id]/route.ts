import { requireViewer } from "@/lib/access";
import { candidateDetails, readResume, saveResume } from "@/lib/candidates";
import { errorResponse, readJson } from "@/lib/errors";
import { idSchema, saveResumeSchema } from "@/lib/schemas/candidate";

export const maxDuration = 180;
type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  try {
    await requireViewer(request);
    const { candidate } = await candidateDetails(idSchema.parse((await params).id));
    return Response.json(candidate, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request, { params }: Context) {
  try {
    await requireViewer(request);
    return Response.json(await readResume(idSchema.parse((await params).id)));
  } catch (error) { return errorResponse(error); }
}

export async function PUT(request: Request, { params }: Context) {
  try {
    const viewer = await requireViewer(request);
    const data = await readJson(request, saveResumeSchema);
    return Response.json(await saveResume(idSchema.parse((await params).id), data, viewer.email));
  } catch (error) { return errorResponse(error); }
}
