import { CHUNK_SIZE, type UploadRequest } from "./schemas/uploads";

export class ApiError extends Error {
  constructor(message: string, public status: number, public details?: unknown) { super(message); }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try { response = await fetch(path, { ...init, cache: "no-store", credentials: "same-origin" }); }
  catch { throw new ApiError("The connection dropped. Please try again.", 503); }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(data?.error || "The request failed. Please try again.", response.status, data?.details);
  return data as T;
}

export function json(method: string, body?: unknown): RequestInit {
  return { method, ...(body !== undefined && { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) };
}

export async function uploadMedia(blob: Blob, payload: UploadRequest, progress?: (value: number) => void) {
  const { ticket, nextOffset } = await api<{ ticket: string; nextOffset: number }>("/api/uploads", json("POST", payload));
  let offset = nextOffset;
  progress?.(offset / blob.size);
  let retries = 0;
  while (offset < blob.size) {
    try {
      const chunk = blob.slice(offset, offset + CHUNK_SIZE);
      const result = await api<{ nextOffset: number }>("/api/uploads", {
        method: "PUT", body: chunk,
        headers: { "x-upload-ticket": ticket, "x-upload-offset": String(offset), "content-type": "application/octet-stream" },
      });
      if (result.nextOffset <= offset) {
        if (retries++ >= 2) throw new ApiError("The upload stopped progressing. Retry the file.", 409);
      } else {
        retries = 0;
      }
      offset = result.nextOffset;
      progress?.(offset / blob.size);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status < 500 || retries++ >= 2) throw error;
    }
  }
  return ticket;
}
