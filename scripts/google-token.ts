import "./env";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { OAuth2Client } from "google-auth-library";

const redirect = "http://localhost:53682/oauth2/callback";
const startPath = "/oauth2/start";
const driveScope = "https://www.googleapis.com/auth/drive.file";
const clientId = process.env.GOOGLE_CLIENT_ID;
const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();

if (!clientId || !clientSecret || !adminEmail) {
  console.error("Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and ADMIN_EMAIL in .env.local first.");
  process.exit(1);
}

const client = new OAuth2Client({ clientId, clientSecret, redirectUri: redirect });
const state = randomBytes(24).toString("base64url");
const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
const link = client.generateAuthUrl({
  access_type: "offline", prompt: "consent", login_hint: adminEmail, state, code_challenge: codeChallenge,
  code_challenge_method: "S256" as import("google-auth-library").CodeChallengeMethod,
  scope: ["openid", "email", driveScope],
});

const server = createServer(async (request, response) => {
  const callback = new URL(request.url ?? "/", redirect);
  if (request.method === "GET" && callback.pathname === startPath) {
    response.writeHead(302, { location: link, "cache-control": "no-store", "referrer-policy": "no-referrer" }).end();
    return;
  }
  if (callback.pathname !== "/oauth2/callback") { response.writeHead(404).end(); return; }
  if (callback.searchParams.get("state") !== state) { response.writeHead(400).end("Invalid OAuth state."); return; }
  try {
    const code = callback.searchParams.get("code");
    if (!code) throw new Error("Consent was not granted.");
    const { tokens } = await client.getToken({ code, codeVerifier });
    if (!tokens.id_token || !tokens.refresh_token) throw new Error("Google did not issue an offline token.");
    if (!tokens.scope?.split(/\s+/).includes(driveScope)) throw new Error("Drive access was not granted.");
    const claims = (await client.verifyIdToken({ idToken: tokens.id_token, audience: clientId })).getPayload();
    if (!claims?.email_verified || claims.email?.toLowerCase() !== adminEmail) {
      throw new Error("The Google account does not match ADMIN_EMAIL.");
    }
    const path = ".env.local";
    const existing = await readFile(path, "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return "";
      throw error;
    });
    const line = "ADMIN_GOOGLE_REFRESH_TOKEN=" + tokens.refresh_token;
    const previous = /^ADMIN_GOOGLE_REFRESH_TOKEN=.*$/m;
    await writeFile(path, previous.test(existing) ? existing.replace(previous, () => line) :
      existing.trimEnd() + "\n" + line + "\n", { mode: 0o600 });
    response.writeHead(200, { "content-type": "text/plain; charset=utf-8" })
      .end("Admin Drive is connected. You can close this tab.");
    console.log("Saved ADMIN_GOOGLE_REFRESH_TOKEN in .env.local.");
  } catch {
    response.writeHead(400, { "content-type": "text/plain; charset=utf-8" })
      .end("Authorization failed. Check the Google OAuth redirect and sign in as the configured admin.");
    console.error("Authorization failed. Check the redirect URI, consent scopes, and admin Google account.");
    process.exitCode = 1;
  } finally { server.close(); }
});

server.on("error", () => {
  console.error("Could not open the OAuth callback on localhost:53682.");
  process.exitCode = 1;
});
server.listen(53682, "localhost", () => console.log("Open this link in a browser and approve access as the admin:\n" + new URL(startPath, redirect).href));
