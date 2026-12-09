import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

GlobalWorkerOptions.workerSrc = workerUrl;
const assets = new URL(`${import.meta.env.BASE_URL}pdfjs/`, document.baseURI).href;

export async function openPdf(bytes) {
  // pdf.js transfers ownership of its input to the worker.
  const document = await PDFDocument.load(bytes);
  const task = getDocument({
    data: bytes.slice(),
    cMapUrl: `${assets}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${assets}standard_fonts/`,
    wasmUrl: `${assets}wasm/`,
    iccUrl: `${assets}iccs/`,
  });
  task.onPassword = () => { void task.destroy(); };
  try {
    const preview = await task.promise;
    if (!preview.numPages || preview.numPages !== document.getPageCount()) {
      throw new Error('The PDF page list could not be read.');
    }
    return { document, preview };
  } catch (error) {
    await task.destroy();
    throw error;
  }
}

export async function makeBlank() {
  const document = await PDFDocument.create();
  document.addPage([595.28, 841.89]);
  return document.save();
}

export async function makeSample() {
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const purple = rgb(.42, .28, .69);
  const ink = rgb(.15, .11, .22);
  const muted = rgb(.38, .33, .46);
  const sections = [
    {
      label: '01  /  WELCOME',
      title: 'Make it yours.',
      subtitle: 'A little room to experiment.',
      lines: ['Add a note with the Text tool.', 'Highlight this sentence or try drawing a line.', 'Upload a PNG or JPEG and place it on the page.'],
    },
    {
      label: '02  /  ORGANIZE',
      title: 'One page at a time.',
      subtitle: 'Make this document work for you.',
      lines: ['Drag a thumbnail to reorder the pages.', 'Use the page controls to rotate or duplicate a page.', 'Import another PDF to add its pages to this document.'],
    },
  ];
  sections.forEach(({ label, title, subtitle, lines }, index) => {
    const page = document.addPage([595.28, 841.89]);
    page.drawRectangle({ x: 0, y: 590, width: 595.28, height: 252, color: rgb(.95, .92, .99) });
    page.drawText('folio.', { x: 52, y: 778, font: bold, size: 25, color: purple });
    page.drawText(label, { x: 52, y: 721, font: bold, size: 11, color: purple });
    page.drawText(title, { x: 52, y: 664, font: bold, size: 43, color: ink });
    page.drawText(subtitle, { x: 53, y: 627, font: regular, size: 15, color: muted });
    page.drawText('TRY IT OUT', { x: 52, y: 534, font: bold, size: 12, color: purple });
    lines.forEach((line, lineIndex) => {
      const y = 485 - lineIndex * 53;
      page.drawCircle({ x: 59, y: y + 4, size: 3.5, color: purple });
      page.drawText(line, { x: 74, y, font: regular, size: 14, color: ink });
    });
    page.drawLine({ start: { x: 52, y: 75 }, end: { x: 543, y: 75 }, color: rgb(.89, .85, .94), thickness: 1 });
    page.drawText(`FOLIO SAMPLE DOCUMENT                                         ${index + 1} / ${sections.length}`, {
      x: 52, y: 54, size: 9, color: muted, font: bold,
    });
  });
  return document.save();
}

export const normalizeRotation = (rotation) => ((rotation % 360) + 360) % 360;
export const textLines = (text) => text.replaceAll('\t', '    ').split(/\r\n?|\n/);

export async function exportPdf(pages, name) {
  const output = await PDFDocument.create();
  output.setTitle(name);
  const font = await output.embedFont(StandardFonts.Helvetica);
  const embeddedImages = new Map();

  for (const [index, entry] of pages.entries()) {
    const [page] = await output.copyPages(entry.source.document, [entry.index]);
    output.addPage(page);
    const original = await entry.source.preview.getPage(entry.index + 1);
    page.setRotation(degrees(normalizeRotation(original.rotate + entry.rotation)));

    for (const mark of entry.marks) {
      const viewport = original.getViewport({ scale: 1, rotation: mark.rotation });
      const point = (x, y) => {
        const [pdfX, pdfY] = viewport.convertToPdfPoint(x, y);
        return { x: pdfX, y: pdfY };
      };
      const origin = point(0, 0);
      const right = point(1, 0);
      const dx = right.x - origin.x;
      const dy = right.y - origin.y;
      const unit = Math.hypot(dx, dy);
      const rotate = degrees(Math.atan2(dy, dx) * 180 / Math.PI);
      const color = hexToRgb(mark.color || '#ffffff');

      if (mark.type === 'text') {
        for (const [lineIndex, line] of textLines(mark.text).entries()) {
          if (!line) continue;
          try {
            font.encodeText(line);
          } catch {
            throw new Error(`Page ${index + 1}: added text contains characters Helvetica cannot embed. Edit that text and export again.`);
          }
          page.drawText(line, {
            ...point(mark.x, mark.y + mark.size * (1 + lineIndex * 1.25)),
            font, size: mark.size * unit, rotate, color,
          });
        }
      } else if (mark.type === 'pen') {
        mark.points.slice(1).forEach(([x, y], pointIndex) => {
          page.drawLine({
            start: point(...mark.points[pointIndex]),
            end: point(x, y),
            thickness: mark.size * unit,
            color,
            lineCap: 1,
          });
        });
      } else {
        const bounds = {
          ...point(mark.x, mark.y + mark.h),
          width: mark.w * unit,
          height: mark.h * unit,
          rotate,
        };
        if (mark.type === 'image') {
          if (!embeddedImages.has(mark.image)) {
            const image = mark.image.type === 'image/png'
              ? await output.embedPng(mark.image.bytes)
              : await output.embedJpg(mark.image.bytes);
            embeddedImages.set(mark.image, image);
          }
          page.drawImage(embeddedImages.get(mark.image), bounds);
        } else {
          page.drawRectangle({ ...bounds, color, opacity: mark.type === 'highlight' ? .35 : 1 });
        }
      }
    }
  }
  return output.save();
}

function hexToRgb(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return rgb((value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
}
