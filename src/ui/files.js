/** File helpers: downloads, uploads, and shrinking images before they are stored. */

export function download(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Make a string safe to use as a file name. */
export const fileSafe = (text) => String(text).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'invoice';

/**
 * Read an image file and scale it down, returned as a data URL.
 * Logos and signatures are stored inside the data, and Web Storage holds only
 * a few megabytes, so a phone photo has to be reduced before it is kept.
 * @param {File} file
 * @param {number} maxSide longest side in pixels
 * @returns {Promise<string>}
 */
export async function readImage(file, maxSide = 480) {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.');
  if (file.size > 8 * 1024 * 1024) throw new Error('That image is larger than 8 MB.');
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('That image could not be read.'); });
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/png');
}

const HTML2PDF = {
  src: 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js',
  integrity: 'sha512-GsLlZN/3F2ErC5ifS5QtgpiJtWd43JWSuIgh7mbzZ8zBps+dvLusV+eNQATqgA/HdeKFVgA5v3S/cIrLF7QnIg==',
};

let pdfLibrary;

/** Load the PDF library the first time it is needed; most visits never pay for it. */
function loadPdfLibrary() {
  pdfLibrary ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = HTML2PDF.src;
    script.integrity = HTML2PDF.integrity;
    script.crossOrigin = 'anonymous';
    script.onload = () => resolve(/** @type {any} */ (window).html2pdf);
    script.onerror = () => { pdfLibrary = undefined; reject(new Error('The PDF library could not be loaded. Check your connection, or use Print.')); };
    document.head.append(script);
  });
  return pdfLibrary;
}

/**
 * Save an invoice element as an A4 PDF.
 * @param {HTMLElement} paper a rendered invoice, not attached to the page
 * @param {string} filename
 */
export async function savePdf(paper, filename) {
  const html2pdf = await loadPdfLibrary();
  const stage = document.createElement('div');
  stage.className = 'pdf-stage';
  paper.classList.add('paper--flat'); // the library clones the element, so the class must be on it
  stage.append(paper);
  document.body.append(stage);
  try {
    await html2pdf().set({
      margin: 10,
      filename,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, backgroundColor: '#ffffff' },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['css', 'legacy'], avoid: 'tr' },
    }).from(paper).save();
  } finally {
    stage.remove();
  }
}
