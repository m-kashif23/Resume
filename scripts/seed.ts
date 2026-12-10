import "./env";
import { ensureWorkspace } from "@/lib/google/index-sheet";

ensureWorkspace().then(({ rootId, spreadsheetId }) => {
  console.log("Drive folder https://drive.google.com/drive/folders/" + rootId);
  console.log("Candidate index https://docs.google.com/spreadsheets/d/" + spreadsheetId + "/edit");
}).catch((error: { code?: number; response?: { status?: number } }) => {
  console.error("Unable to seed Drive and Sheets. Verify the OAuth token, enabled APIs, and environment variables.",
    error.response?.status ?? error.code ?? "");
  process.exitCode = 1;
});
