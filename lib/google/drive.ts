import type { drive_v3 } from "googleapis/build/src/apis/drive";
import { AppError } from "@/lib/errors";
import { driveFetch, googleAdmin } from "./client";

export const FOLDER = "application/vnd.google-apps.folder";
export const SPREADSHEET = "application/vnd.google-apps.spreadsheet";
export const FILE_FIELDS = "id,name,mimeType,size,parents,webViewLink,appProperties,trashed";

function escaped(value: string) {
  return "'" + value.replaceAll("\\", "\\\\").replaceAll("'", "\\'") + "'";
}

export async function findDriveFile(search: {
  parent?: string; name?: string; mimeType?: string; property?: { key: string; value: string };
}) {
  const conditions = ["trashed = false"];
  if (search.name) conditions.push("name = " + escaped(search.name));
  if (search.mimeType) conditions.push("mimeType = " + escaped(search.mimeType));
  if (search.parent) conditions.push(escaped(search.parent) + " in parents");
  if (search.property) conditions.push("appProperties has { key=" + escaped(search.property.key) +
    " and value=" + escaped(search.property.value) + " }");
  const { data } = await googleAdmin().drive.files.list({
    q: conditions.join(" and "), spaces: "drive", fields: "files(" + FILE_FIELDS + ")",
    orderBy: "createdTime", pageSize: 25,
  });
  return data.files?.[0] ?? null;
}

export async function ensureDriveFile(name: string, mimeType: string, parent: string, candidateId?: string) {
  const property = candidateId ? { key: "candidateId", value: candidateId } : undefined;
  const existing = await findDriveFile({ parent, mimeType, name: candidateId ? undefined : name, property });
  if (existing?.id) {
    if (candidateId && existing.name !== name) await renameDriveFile(existing.id, name);
    return existing.id;
  }
  const { data } = await googleAdmin().drive.files.create({
    requestBody: {
      name, mimeType, parents: [parent],
      ...(candidateId && { appProperties: { candidateId } }),
    },
    fields: "id",
  });
  if (!data.id) throw new AppError(503, "Drive did not return a file ID. Please retry.");
  return data.id;
}

export async function getDriveFile(id: string): Promise<drive_v3.Schema$File | null> {
  try {
    const { data } = await googleAdmin().drive.files.get({ fileId: id, fields: FILE_FIELDS });
    return data.trashed ? null : data;
  } catch (error) {
    if ((error as { code?: number }).code === 404) return null;
    throw error;
  }
}

export function driveLink(id: string) {
  return "https://drive.google.com/open?id=" + encodeURIComponent(id);
}

export async function renameDriveFile(id: string, name: string) {
  await googleAdmin().drive.files.update({ fileId: id, requestBody: { name }, fields: "id" });
}

export async function moveDriveFile(id: string, target: string) {
  const file = await getDriveFile(id);
  if (!file) throw new AppError(404, "The file could not be found in Drive.");
  if (file.parents?.includes(target)) return file;
  const { data } = await googleAdmin().drive.files.update({
    fileId: id, addParents: target, removeParents: file.parents?.join(","),
    fields: FILE_FIELDS,
  });
  return data;
}

export async function trashDriveFile(id: string) {
  if (await getDriveFile(id)) {
    await googleAdmin().drive.files.update({ fileId: id, requestBody: { trashed: true }, fields: "id" });
  }
}

export async function streamDriveFile(id: string, range?: string | null) {
  const headers = new Headers();
  if (range && /^bytes=(?:\d+-\d*|-\d+)$/.test(range)) headers.set("range", range);
  const source = await driveFetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(id) + "?alt=media", { headers });
  if (source.ok || source.status === 416) return source;
  if (source.status === 404) throw new AppError(404, "This file is no longer available.");
  throw new AppError(503, "Drive could not open the file. Please retry.");
}
