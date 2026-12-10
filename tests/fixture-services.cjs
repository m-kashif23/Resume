const nock = require("nock");
const { generateKeyPairSync, sign } = require("node:crypto");
const { mkdirSync, writeFileSync } = require("node:fs");
const { dirname } = require("node:path");

if (!process.env.RIZURF_FIXTURE_STATE) throw new Error("The fixture needs a local state path.");

const files = new Map();
const uploads = new Map();
const books = new Map();
const namedRanges = new Set();
const operations = [];
let sequence = 0;
let activeParses = 0;
let parallelParses = 0;
let retriedPdf = false;
const nextId = () => "fixture-" + ++sequence;

function publish() {
  mkdirSync(dirname(process.env.RIZURF_FIXTURE_STATE), { recursive: true });
  const state = {
    files: Array.from(files.values(), ({ bytes, ...file }) => ({ ...file, magic: bytes?.subarray(0, 8).toString("hex") })),
    books: Object.fromEntries(Array.from(books, ([id, tabs]) => [id, Array.from(tabs.values())])),
    operations, parallelParses,
  };
  writeFileSync(process.env.RIZURF_FIXTURE_STATE, JSON.stringify(state, null, 2));
}
publish();

function jsonBody(body) { return typeof body === "string" ? JSON.parse(body) : body; }

function fileResponse(item) {
  const { bytes, ...metadata } = item;
  return metadata;
}

function newTab(id, title, columnCount = 26) {
  return { sheetId: id, title, gridProperties: { columnCount }, rows: [] };
}

function bytesFrom(body, length) {
  if (Buffer.isBuffer(body)) return body;
  if (body?.type === "Buffer") return Buffer.from(body.data);
  if (typeof body === "string" && body.length === length * 2 && /^[0-9a-f]+$/i.test(body)) return Buffer.from(body, "hex");
  return Buffer.from(body || "");
}

function problem(message, status = 404) {
  return [status, { error: { code: status, message } }];
}

nock.disableNetConnect();
nock.enableNetConnect(/^(localhost|127\.0\.0\.1)(:\d+)?$/);
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const signer = { alg: "RS256", kid: "fixture-google-key" };
const issuer = "https://accounts.google.com";
const tokenEndpoint = "https://oauth2.googleapis.com/token";
const googleProfiles = new Map();
nock(issuer).persist().get("/.well-known/openid-configuration").reply(200, {
  issuer, authorization_endpoint: issuer + "/o/oauth2/v2/auth", token_endpoint: tokenEndpoint,
  jwks_uri: "https://www.googleapis.com/oauth2/v3/certs",
  userinfo_endpoint: "https://openidconnect.googleapis.com/v1/userinfo",
  response_types_supported: ["code"], subject_types_supported: ["public"],
  code_challenge_methods_supported: ["S256"], id_token_signing_alg_values_supported: ["RS256"],
  token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post"],
});
nock("https://www.googleapis.com").persist().get("/oauth2/v3/certs").reply(200, {
  keys: [{ ...publicKey.export({ format: "jwk" }), ...signer, use: "sig" }],
});
nock("https://openidconnect.googleapis.com").persist().get("/v1/userinfo").reply(function () {
  const accessToken = this.req.headers.authorization?.replace(/^Bearer /i, "");
  const profile = googleProfiles.get(accessToken);
  return profile ? [200, profile] : problem("Invalid token", 401);
});
nock("https://oauth2.googleapis.com").persist().post("/token")
  .reply((_, body) => {
    const form = new URLSearchParams(body);
    if (form.get("grant_type") !== "authorization_code") {
      return [200, { access_token: "fixture-access-token", expires_in: 3600, token_type: "Bearer" }];
    }
    const profile = JSON.parse(Buffer.from(form.get("code"), "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    const identity = { sub: profile.email, name: "Fixture Recruiter", email: profile.email, email_verified: profile.verified };
    const claims = { ...identity, iss: issuer, aud: "fixture-google-client",
      nonce: profile.nonce, iat: now, exp: now + 600 };
    const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const content = encode(signer) + "." + encode(claims);
    const idToken = content + "." + sign("RSA-SHA256", Buffer.from(content), privateKey).toString("base64url");
    const accessToken = nextId();
    googleProfiles.set(accessToken, identity);
    return [200, { access_token: accessToken, id_token: idToken, expires_in: 3600, token_type: "Bearer" }];
  });

const drive = nock("https://www.googleapis.com").persist();
drive.get("/drive/v3/files/generateIds").query(true).reply(() => [200, { ids: [nextId()] }]);
drive.get("/drive/v3/files").query(true).reply((uri) => {
  const query = new URL(uri, "https://www.googleapis.com").searchParams.get("q") || "";
  const parent = query.match(/'([^']+)' in parents/)?.[1];
  const name = query.match(/name = '([^']+)'/)?.[1];
  const mime = query.match(/mimeType = '([^']+)'/)?.[1];
  const prop = query.match(/key='([^']+)' and value='([^']+)'/);
  const matches = [...files.values()].filter((file) => !file.trashed &&
    (!parent || file.parents.includes(parent)) && (!name || file.name === name) &&
    (!mime || file.mimeType === mime) && (!prop || file.appProperties?.[prop[1]] === prop[2]));
  return [200, { files: matches.map(fileResponse) }];
});
drive.post("/drive/v3/files").query(true).reply((_, value) => {
  const data = jsonBody(value);
  const id = nextId();
  const file = { ...data, id, trashed: false };
  files.set(id, file);
  if (file.mimeType === "application/vnd.google-apps.spreadsheet") books.set(id, new Map([[0, newTab(0, "Sheet1")]]));
  publish();
  return [200, fileResponse(file)];
});
drive.get(/^\/drive\/v3\/files\/fixture-\d+$/).query(true).reply(function (uri) {
  const url = new URL(uri, "https://www.googleapis.com");
  const file = files.get(url.pathname.split("/").at(-1));
  if (!file) return problem("File not found");
  if (url.searchParams.get("alt") !== "media") return [200, fileResponse(file)];
  if (!file.bytes || file.trashed) return problem("Media not found");
  const header = this.req.headers.range;
  if (header && /^bytes=\d+-\d*$/.test(header)) {
    const [from, to] = header.replace("bytes=", "").split("-");
    const start = Number(from);
    const end = Math.min(to ? Number(to) : file.bytes.length - 1, file.bytes.length - 1);
    const data = file.bytes.subarray(start, end + 1);
    return [206, data, { "Content-Type": file.mimeType, "Content-Length": data.length,
      "Content-Range": "bytes " + start + "-" + end + "/" + file.bytes.length }];
  }
  return [200, file.bytes, { "Content-Type": file.mimeType, "Content-Length": file.bytes.length }];
});
drive.patch(/^\/drive\/v3\/files\/fixture-\d+$/).query(true).reply((uri, body) => {
  const url = new URL(uri, "https://www.googleapis.com");
  const file = files.get(url.pathname.split("/").at(-1));
  if (!file) return problem("File not found");
  if (body) Object.assign(file, jsonBody(body));
  const add = url.searchParams.get("addParents")?.split(",") ?? [];
  const remove = url.searchParams.get("removeParents")?.split(",") ?? [];
  file.parents = [...new Set([...file.parents.filter((parent) => !remove.includes(parent)), ...add])];
  publish();
  return [200, fileResponse(file)];
});
drive.post("/upload/drive/v3/files").query(true).reply(function (_, body) {
  const data = jsonBody(body);
  uploads.set(data.id, { data, bytes: Buffer.alloc(0), expected: Number(this.req.headers["x-upload-content-length"]) });
  return [200, "", { Location: "https://www.googleapis.com/upload/drive/v3/files?upload_id=" + data.id }];
});
drive.put("/upload/drive/v3/files").query(true).reply(function (uri, body) {
  const id = new URL(uri, "https://www.googleapis.com").searchParams.get("upload_id");
  const stage = uploads.get(id);
  if (!stage) return problem("Upload not found");
  if (files.has(id)) return [200, fileResponse(files.get(id))];
  const range = String(this.req.headers["content-range"]);
  if (range.startsWith("bytes */")) {
    return [308, "", stage.bytes.length ? { Range: "bytes=0-" + (stage.bytes.length - 1) } : {}];
  }
  const parts = range.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
  if (!parts) return problem("Bad range", 400);
  const [, offset, last, size] = parts.map(Number);
  const bytes = bytesFrom(body, last - offset + 1);
  if (offset !== stage.bytes.length || bytes.length !== last - offset + 1 || size !== stage.expected) {
    return problem("Invalid chunk offset, size, or body", 400);
  }
  stage.bytes = Buffer.concat([stage.bytes, bytes]);
  operations.push({ type: "chunk", id, bytes: bytes.length });
  if (stage.bytes.length < stage.expected) return [308, "", { Range: "bytes=0-" + (stage.bytes.length - 1) }];
  const file = { ...stage.data, bytes: stage.bytes, size: String(stage.expected), trashed: false };
  files.set(id, file);
  publish();
  return [200, fileResponse(file)];
});

const sheets = nock("https://sheets.googleapis.com").persist();
sheets.get(/^\/v4\/spreadsheets\/fixture-\d+$/).query(true).reply((uri) => {
  const id = new URL(uri, "https://sheets.googleapis.com").pathname.split("/").at(-1);
  const book = books.get(id);
  if (!book) return problem("Workbook not found");
  return [200, { sheets: [...book.values()].map(({ rows, ...properties }) => ({ properties })) }];
});
sheets.get(/^\/v4\/spreadsheets\/fixture-\d+\/values\/.+$/).query(true).reply((uri) => {
  const [, , , id, , range] = new URL(uri, "https://sheets.googleapis.com").pathname.split("/");
  const title = decodeURIComponent(range).match(/^'([^']+)'/)?.[1];
  const tab = [...(books.get(id)?.values() ?? [])].find((item) => item.title === title);
  if (!tab) return problem("Tab not found");
  return [200, { values: decodeURIComponent(range).endsWith("!1:1") ? tab.rows.slice(0, 1) : tab.rows }];
});
sheets.post(/^\/v4\/spreadsheets\/fixture-\d+:batchUpdate$/).query(true).reply((uri, body) => {
  const id = new URL(uri, "https://sheets.googleapis.com").pathname.split("/").at(-1).split(":")[0];
  const book = books.get(id);
  if (!book) return problem("Workbook not found");
  const requests = jsonBody(body).requests;
  if (requests.some((request) => request.addNamedRange && namedRanges.has(id + ":" + request.addNamedRange.namedRange.name))) {
    return problem("Named range already exists", 400);
  }
  const replies = requests.map((request) => {
    if (request.addNamedRange) {
      namedRanges.add(id + ":" + request.addNamedRange.namedRange.name);
      return { addNamedRange: request.addNamedRange };
    }
    if (request.addSheet) {
      const properties = request.addSheet.properties;
      const tab = newTab(properties.sheetId ?? ++sequence, properties.title, properties.gridProperties.columnCount);
      book.set(tab.sheetId, tab);
      return { addSheet: { properties: { sheetId: tab.sheetId, title: tab.title } } };
    }
    if (request.deleteSheet) { book.delete(request.deleteSheet.sheetId); return {}; }
    if (request.updateSheetProperties) {
      const { properties } = request.updateSheetProperties;
      Object.assign(book.get(properties.sheetId).gridProperties, properties.gridProperties);
      return {};
    }
    const command = request.appendCells || request.updateCells;
    const key = command.sheetId ?? command.start?.sheetId ?? command.range?.sheetId;
    const tab = book.get(key);
    const rows = (command.rows ?? []).map((row) => (row.values ?? []).map((value) => value.userEnteredValue?.stringValue ?? ""));
    if (request.appendCells) tab.rows.push(...rows);
    else if (command.start) rows.forEach((row, index) => { tab.rows[command.start.rowIndex + index] = row; });
    else if (command.range) tab.rows[command.range.startRowIndex] = [];
    return {};
  });
  publish();
  return [200, { replies }];
});

const transcript = "Shortlist Nurr Aisyah, Data Science intern, starting 12 January 2027 for six months, strong Python and Power BI.";
const openai = nock("https://api.openai.com").persist();
openai.post("/v1/audio/transcriptions").reply(function (_, body) {
  const upload = typeof body === "string" ? body : Buffer.from(body).toString("utf8");
  if (!/gpt-4o-transcribe/.test(upload) && !/6770742d346f2d7472616e736372696265/.test(upload)) {
    return [400, { error: { message: "Incorrect transcription model" } }];
  }
  operations.push({ type: "transcription" });
  publish();
  return [200, { text: transcript }];
});

const resumes = [
  { candidateName: "Nur Aisyah", email: "nur@example.test", phone: "+60 12 000 0101", positionApplying: "Analytics Intern",
    university: "University of Malaya", degree: "BSc Data Science", skills: ["Python", "Power BI"],
    resumeSummary: "Studies data science at the University of Malaya. Built reporting dashboards with Power BI. Uses Python for data cleaning." },
  { candidateName: "Wei Lin Tan", email: "wei@example.test", phone: null, positionApplying: "Product Design Intern",
    university: "Universiti Sains Malaysia", degree: "BA Design", skills: ["Figma", "Research"],
    resumeSummary: "Studies design at Universiti Sains Malaysia. Builds prototypes in Figma. Has experience conducting interviews." },
  { candidateName: "Arjun Raman", email: null, phone: null, positionApplying: "Software Intern (inferred)",
    university: "Monash University Malaysia", degree: "BSc Computer Science", skills: ["TypeScript"],
    resumeSummary: "Studies computer science at Monash University Malaysia. Developed a TypeScript application. Contributed to a class project." },
  { candidateName: "Alex Example", email: "alex@example.test", phone: "+60 12 000 0202", positionApplying: "Data Intern",
    university: "Universiti Malaya", degree: "BSc Statistics", skills: ["R", "SQL"],
    resumeSummary: "Studies statistics at Universiti Malaya. Analysed survey data in R. Writes SQL reports." },
];

openai.post("/v1/responses").reply(async (_, body) => {
  const input = jsonBody(body);
  let fields;
  if (input.text.format.name === "voice_fields") {
    if (!input.instructions.includes("Asia/Kuala_Lumpur")) return [400, { error: { message: "Timezone missing" } }];
    if (!input.text.format.schema?.properties?.decision) return [400, { error: { message: "Decision field missing" } }];
    const note = typeof input.input === "string" ? input.input : "";
    const blank = { positionApplying: null, internshipStart: null, internshipEnd: null, recruiterNotes: null };
    if (note.includes("New person")) fields = { ...blank, candidateName: "New person", recruiterNotes: "Available to interview", decision: null };
    else if (note.includes("Wei Lin Tan")) fields = { ...blank, candidateName: "Wei Lin Tan", recruiterNotes: "Waiting for the design brief", decision: "hold" };
    else if (note.includes("Arjun Raman")) fields = { ...blank, candidateName: "Arjun Raman", decision: "reject" };
    else if (note.includes("Access Flow Example")) fields = { ...blank, candidateName: "Access Flow Example", decision: "approve" };
    else fields = { candidateName: "Nurr Aisyah", positionApplying: "Data Science Intern",
      internshipStart: "2027-01-12", internshipEnd: null, recruiterNotes: "strong Python and Power BI", decision: "shortlist" };
  } else {
    const content = input.input[0].content;
    const suppliedText = content.map(({ text }) => text ?? "").join(" ");
    const vision = content.some(({ type }) => type === "input_image" || type === "input_file");
    if (vision && input.model !== "gpt-4o") return [400, { error: { message: "Vision model missing" } }];
    if (vision && !retriedPdf) {
      retriedPdf = true;
      return [422, { error: { message: "Fixture first scan failed" } }];
    }
    fields = vision ? resumes[2] : resumes.find((resume) => suppliedText.includes(resume.candidateName));
    if (!fields) return [422, { error: { message: "No fixture resume matched" } }];
    activeParses++;
    parallelParses = Math.max(parallelParses, activeParses);
    await new Promise((resolve) => setTimeout(resolve, 140));
    activeParses--;
    operations.push({ type: "parse", model: input.model, candidate: fields.candidateName, vision });
  }
  publish();
  return [200, {
    id: nextId(), object: "response", created_at: 0, status: "completed", error: null, model: input.model,
    output: [{ id: nextId(), type: "message", role: "assistant", status: "completed",
      content: [{ type: "output_text", text: JSON.stringify(fields), annotations: [] }] }],
  }];
});
