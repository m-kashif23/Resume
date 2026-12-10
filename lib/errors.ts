import { z } from "zod";

export class AppError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
    this.name = "AppError";
  }
}

export function errorResponse(error: unknown) {
  if (error instanceof AppError) {
    return Response.json({ error: error.message, details: error.details }, { status: error.status });
  }
  if (error instanceof z.ZodError) {
    return Response.json({ error: error.issues[0]?.message ?? "Check the submitted fields." }, { status: 400 });
  }
  const upstream = error as { name?: string; status?: number; response?: { status?: number } } | null;
  // Provider exceptions can include request bodies and OAuth headers.
  console.error("Rizurf request failed", upstream?.name, upstream?.response?.status ?? upstream?.status);
  return Response.json({ error: "The service is temporarily unavailable. Please try again." }, { status: 503 });
}

export async function readJson<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  if (!request.headers.get("content-type")?.includes("application/json")) {
    throw new AppError(415, "Send the form as JSON.");
  }
  const body = await request.text();
  if (body.length > 100_000) throw new AppError(413, "The form is too large.");
  let parsed: unknown;
  try { parsed = JSON.parse(body); } catch { throw new AppError(400, "The form could not be read."); }
  return schema.parse(parsed);
}
