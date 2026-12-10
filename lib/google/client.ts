import { OAuth2Client } from "google-auth-library";
import { drive } from "googleapis/build/src/apis/drive/index.js";
import { sheets } from "googleapis/build/src/apis/sheets/index.js";
import { AppError } from "@/lib/errors";

let google: ReturnType<typeof connect> | undefined;

function connect() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const refreshToken = process.env.ADMIN_GOOGLE_REFRESH_TOKEN;
  if (!clientId || !clientSecret || !refreshToken) {
    throw new AppError(503, "Admin Drive is not connected. Complete the Google setup in the README.");
  }
  const auth = new OAuth2Client({ clientId, clientSecret });
  auth.setCredentials({ refresh_token: refreshToken });
  return { auth, drive: drive({ version: "v3", auth }), sheets: sheets({ version: "v4", auth }) };
}

export function googleAdmin() {
  return google ??= connect();
}

export async function driveFetch(url: string, options: RequestInit = {}) {
  const { token } = await googleAdmin().auth.getAccessToken();
  if (!token) throw new AppError(503, "Admin Drive authorization needs to be renewed.");
  const headers = new Headers(options.headers);
  headers.set("authorization", "Bearer " + token);
  return fetch(url, { ...options, headers, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(45_000) });
}
