import { requireViewer } from "@/lib/access";
import { listCandidates } from "@/lib/candidates";
import { AppError, errorResponse } from "@/lib/errors";

const headers = ["Name", "Email", "Position", "Start date", "End date", "Summary"];
const csvCell = (value: string) => {
  const safe = /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/u.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
};

export async function GET(request: Request) {
  try {
    await requireViewer(request);
    const format = new URL(request.url).searchParams.get("format") || "csv";
    if (format !== "csv" && format !== "xlsx") throw new AppError(400, "Choose CSV or Excel.");
    const rows = (await listCandidates()).filter((candidate) => candidate.status === "Shortlisted")
      .map((candidate) => [candidate.candidateName, candidate.email, candidate.positionApplying,
        candidate.internshipStart, candidate.internshipEnd, candidate.resumeSummary]);
    const responseHeaders = new Headers({
      "content-disposition": 'attachment; filename="rizurf-shortlist.' + format + '"',
      "cache-control": "private, no-store",
    });
    if (format === "csv") {
      responseHeaders.set("content-type", "text/csv; charset=utf-8");
      return new Response("\uFEFF" + [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n"), { headers: responseHeaders });
    }
    const { default: writeExcelFile } = await import("write-excel-file/node");
    const bytes = await writeExcelFile([
      headers.map((value) => ({ value, fontWeight: "bold", color: "#FFFFFF", backgroundColor: "#006BD6" })),
      ...rows.map((row) => row.map((value, index) => ({ value, wrap: index === 5, alignVertical: "top" as const }))),
    ], {
      sheet: "Shortlisted",
      columns: [28, 34, 30, 16, 16, 74].map((width) => ({ width })),
      stickyRowsCount: 1,
    }).toBuffer();
    responseHeaders.set("content-type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    return new Response(Uint8Array.from(bytes), { headers: responseHeaders });
  } catch (error) { return errorResponse(error); }
}
