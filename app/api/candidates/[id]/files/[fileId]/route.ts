import { z } from "zod";
import { requireViewer } from "@/lib/access";
import { candidateMedia } from "@/lib/candidates";
import { errorResponse } from "@/lib/errors";
import { idSchema } from "@/lib/schemas/candidate";

export const maxDuration = 90;

export async function GET(request: Request, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  try {
    await requireViewer(request);
    const { id, fileId } = await params;
    const download = new URL(request.url).searchParams.has("download");
    return await candidateMedia(
      idSchema.parse(id), z.string().regex(/^[\w-]{1,160}$/).parse(fileId),
      request.headers.get("range"), download,
    );
  } catch (error) { return errorResponse(error); }
}
