import { requireViewer } from "@/lib/access";
import { AppError, errorResponse, readJson } from "@/lib/errors";
import { beginUpload, openTicket, receiveChunk } from "@/lib/google/uploads";
import { voiceUploadSchema } from "@/lib/schemas/uploads";

export const maxDuration = 90;

export async function POST(request: Request) {
  try {
    const viewer = await requireViewer(request);
    const data = await readJson(request, voiceUploadSchema);
    return Response.json(await beginUpload(data, viewer.email));
  } catch (error) { return errorResponse(error); }
}

export async function PUT(request: Request) {
  try {
    const viewer = await requireViewer(request);
    const ticket = openTicket(request.headers.get("x-upload-ticket") ?? "", viewer.email);
    if (ticket.payload.kind !== "voice") throw new AppError(400, "Resumes are submitted through the application form.");
    return Response.json({ nextOffset: await receiveChunk(request, ticket) });
  } catch (error) { return errorResponse(error); }
}
