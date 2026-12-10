import { requireViewer } from "@/lib/access";
import { registerResume } from "@/lib/candidates";
import { errorResponse, readJson } from "@/lib/errors";
import { beginUpload, completedUpload, openTicket, receiveChunk } from "@/lib/google/uploads";
import { uploadSchema } from "@/lib/schemas/uploads";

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
    const nextOffset = await receiveChunk(request, ticket);
    if (nextOffset === ticket.payload.size && ticket.payload.kind === "resume") {
      await registerResume(ticket.payload, await completedUpload(ticket), viewer.email);
    }
    return Response.json({ nextOffset });
  } catch (error) { return errorResponse(error); }
}
