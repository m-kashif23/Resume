import { requireSameOrigin } from "@/lib/access";
import { registerApplication } from "@/lib/candidates";
import { AppError, errorResponse, readJson } from "@/lib/errors";
import { beginApplicationUpload, completedUpload, openApplicationTicket, receiveChunk } from "@/lib/google/uploads";
import { applicationUploadSchema } from "@/lib/schemas/application";

export const maxDuration = 90;

const startWindow = 10 * 60_000;
const applicationStarts = new Map<string, { expires: number; count: number }>();

function limitStarts(request: Request) {
  const now = Date.now();
  const ip = (request.headers.get("x-vercel-forwarded-for") || request.headers.get("x-forwarded-for") ||
    "unknown").split(",")[0].trim().slice(0, 64);
  for (const [address, activity] of applicationStarts) {
    if (activity.expires <= now) applicationStarts.delete(address);
  }
  const activity = applicationStarts.get(ip);
  if ((activity?.count ?? 0) >= 15 || (!activity && applicationStarts.size >= 2048)) {
    throw new AppError(429, "Too many applications were started. Please wait a few minutes and try again.");
  }
  if (activity) activity.count++;
  else applicationStarts.set(ip, { expires: now + startWindow, count: 1 });
}

function publicError(error: unknown) {
  if (error instanceof AppError && error.status >= 500) {
    return errorResponse(new AppError(503, "Applications are temporarily unavailable. Please try again in a moment."));
  }
  return errorResponse(error);
}

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const data = await readJson(request, applicationUploadSchema);
    if (data.website) throw new AppError(400, "The application could not be submitted. Please review the form and try again.");
    limitStarts(request);
    const upload = await beginApplicationUpload(data.resume, data.fields);
    if (upload.nextOffset === data.resume.size) {
      const ticket = openApplicationTicket(upload.ticket);
      await registerApplication(ticket.payload, await completedUpload(ticket), ticket.application);
    }
    return Response.json(upload, { headers: { "cache-control": "no-store" } });
  } catch (error) { return publicError(error); }
}

export async function PUT(request: Request) {
  try {
    requireSameOrigin(request);
    const ticket = openApplicationTicket(request.headers.get("x-upload-ticket") ?? "");
    const nextOffset = await receiveChunk(request, ticket);
    if (nextOffset === ticket.payload.size) {
      await registerApplication(ticket.payload, await completedUpload(ticket), ticket.application);
    }
    return Response.json({ nextOffset }, { headers: { "cache-control": "no-store" } });
  } catch (error) { return publicError(error); }
}
