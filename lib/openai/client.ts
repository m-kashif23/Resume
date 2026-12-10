import OpenAI from "openai";
import { AppError } from "@/lib/errors";

let client: OpenAI | undefined;

export function openAI() {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new AppError(503, "OpenAI is not configured. Add the server API key and retry.");
  return client ??= new OpenAI({ apiKey, timeout: 85_000, maxRetries: 1 });
}
