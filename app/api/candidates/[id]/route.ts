import { requireViewer } from "@/lib/access";
import { deleteCandidate, editCandidate } from "@/lib/candidates";
import { errorResponse, readJson } from "@/lib/errors";
import { candidateFields, idSchema } from "@/lib/schemas/candidate";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  try {
    const viewer = await requireViewer(request);
    return Response.json(await editCandidate(
      idSchema.parse((await params).id), await readJson(request, candidateFields), viewer.email,
    ));
  } catch (error) { return errorResponse(error); }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    await requireViewer(request, true);
    await deleteCandidate(idSchema.parse((await params).id));
    return new Response(null, { status: 204 });
  } catch (error) { return errorResponse(error); }
}
