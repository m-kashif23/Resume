import { requireViewer } from "@/lib/access";
import { registerResume } from "@/lib/candidates";
import { AppError, errorResponse, readJson } from "@/lib/errors";
import { beginUpload, completedUpload, openTicket, sendChunk } from "@/lib/google/uploads";
import { CHUNK_SIZE, uploadSchema } from "@/lib/schemas/uploads";

export const maxDuration = 90;

export async function POST(request: Request) {
  try {
    const viewer = await requireViewer(request);
    const data = await readJson(request, uploadSchema);
    const upload = await beginUpload(data, viewer.email);
    if (upload.nextOffset === data.size && data.kind === "resume") {
      const file = await completedUpload(openTicket(upload.ticket, viewer.email));
      await registerResume(data, file, viewer.email);
    }
    return Response.json(upload);
  } catch (error) { return errorResponse(error); }
}

export async function PUT(request: Request) {
  try {
    const viewer = await requireViewer(request);
    const ticket = openTicket(request.headers.get("x-upload-ticket") ?? "", viewer.email);
    const offset = Number(request.headers.get("x-upload-offset") ?? NaN);
    if (Number(request.headers.get("content-length")) > CHUNK_SIZE) {
      throw new AppError(413, "This upload chunk is too large.");
    }
    const nextOffset = await sendChunk(ticket, offset, await request.arrayBuffer());
    if (nextOffset === ticket.payload.size && ticket.payload.kind === "resume") {
      await registerResume(ticket.payload, await completedUpload(ticket), viewer.email);
    }
    return Response.json({ nextOffset });
  } catch (error) { return errorResponse(error); }
}
