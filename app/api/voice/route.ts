import { requireViewer } from "@/lib/access";
import { processVoice, saveShortlist } from "@/lib/candidates";
import { errorResponse, readJson } from "@/lib/errors";
import { shortlistSchema, voiceInputSchema } from "@/lib/schemas/candidate";

export const maxDuration = 180;

export async function POST(request: Request) {
  try {
    const viewer = await requireViewer(request);
    return Response.json(await processVoice(await readJson(request, voiceInputSchema), viewer.email));
  } catch (error) { return errorResponse(error); }
}

export async function PUT(request: Request) {
  try {
    const viewer = await requireViewer(request);
    return Response.json(await saveShortlist(await readJson(request, shortlistSchema), viewer.email));
  } catch (error) { return errorResponse(error); }
}
