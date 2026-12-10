import { PDFDocument } from "pdf-lib";

async function rasterize(file: File) {
  const url = URL.createObjectURL(file);
  try {
    const element = new Image();
    await new Promise<void>((resolve, reject) => {
      element.onload = () => resolve();
      element.onerror = () => reject(new Error("Couldn’t read " + file.name + ". Choose a JPEG or PNG photo."));
      element.src = url;
    });
    const scale = Math.min(1, 1800 / Math.max(element.naturalWidth, element.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(element.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(element.naturalHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("The browser couldn’t prepare this photo.");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(element, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      (image) => image ? resolve(image) : reject(new Error("The browser couldn’t convert this photo.")), "image/jpeg", 0.85,
    ));
    return blob.arrayBuffer();
  } finally { URL.revokeObjectURL(url); }
}

export async function photosToPdf(files: File[]) {
  const document = await PDFDocument.create();
  for (const file of files) {
    const image = await document.embedJpg(await rasterize(file));
    const page = document.addPage([595, 842]);
    const fit = image.scaleToFit(595, 842);
    page.drawImage(image, { ...fit, x: (595 - fit.width) / 2, y: (842 - fit.height) / 2 });
  }
  const filename = (files[0].name.replace(/\.[^.]+$/, "").slice(0, 242) || "Scanned resume") + ".pdf";
  return new File([Uint8Array.from(await document.save())], filename, { type: "application/pdf" });
}
