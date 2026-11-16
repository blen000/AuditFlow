'use client';

import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';

/** Mark on-screen-only parts of a report (e.g. row action menus) to leave them out of exports. */
export const EXPORT_EXCLUDE_ATTR = 'data-export-exclude';
const isExcluded = (el: Element) => el.hasAttribute?.(EXPORT_EXCLUDE_ATTR) ?? false;

/** Renders a report element to an A4 portrait PDF, splitting it across pages. */
export async function exportElementToPdf(element: HTMLElement, fileName: string) {
  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    logging: false,
    backgroundColor: '#ffffff',
    windowWidth: element.scrollWidth,
    windowHeight: element.scrollHeight,
    ignoreElements: isExcluded,
  });
  const imgData = canvas.toDataURL('image/png');
  const pdf = new jsPDF('p', 'mm', 'a4');
  const imgProps = pdf.getImageProperties(imgData);
  const margin = 10;
  const pdfWidth = pdf.internal.pageSize.getWidth();
  const pdfHeight = pdf.internal.pageSize.getHeight();
  const usableWidth = pdfWidth - margin * 2;
  const usableHeight = pdfHeight - margin * 2;
  const scaledHeight = (imgProps.height * usableWidth) / imgProps.width;

  let heightLeft = scaledHeight;
  let position = 0;

  pdf.addImage(imgData, 'PNG', margin, margin, usableWidth, scaledHeight);
  heightLeft -= usableHeight;

  while (heightLeft > 0) {
    position = heightLeft - scaledHeight;
    pdf.addPage();
    pdf.addImage(imgData, 'PNG', margin, position + margin, usableWidth, scaledHeight);
    heightLeft -= usableHeight;
  }

  pdf.save(fileName);
}

const WORD_STYLES = `
  <style>
    @page { size: A4 portrait; margin: 15mm; }
    html, body { width: 100%; margin: 0; padding: 0; }
    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; color: #000; background: #fff; }
    .export-report { width: 100%; max-width: 100%; box-sizing: border-box; }
    .export-report table { border-collapse: collapse; width: 100%; table-layout: fixed; word-break: break-word; }
    .export-report th, .export-report td { border: 1px solid black; padding: 8px; text-align: left; font-size: 9pt; white-space: normal; vertical-align: top; }
    .export-report thead { display: table-header-group; }
    .export-report tfoot { display: table-footer-group; }
    .export-report tr { page-break-inside: avoid; break-inside: avoid; }
    .export-report h1 { color: #8B5CF6; font-size: 18pt; text-align: center; text-transform: uppercase; font-weight: bold; margin: 0 0 12px; }
    .export-report h2 { font-size: 14pt; text-align: center; margin: 0 0 20px; text-transform: uppercase; }
    .export-report h3 { font-size: 12pt; font-weight: bold; margin: 24px 0 12px; text-transform: uppercase; border-bottom: 1px solid #eee; }
    .export-report ul { margin: 0; padding-left: 16px; }
    .export-report .font-mono { font-family: 'Courier New', Courier, monospace; }
    .export-report .text-primary { color: #8B5CF6; }
    .export-report .text-center { text-align: center; }
    .export-report .uppercase { text-transform: uppercase; }
    .export-report .font-bold { font-weight: bold; }
    .export-report .underline { text-decoration: underline; }
    .export-report .italic { font-style: italic; }
    .export-report .avoid-page-break { page-break-inside: avoid; break-inside: avoid; }
  </style>
`;

/** Downloads a report element as a Word-compatible .doc file. */
export function exportElementToWord(element: HTMLElement, fileName: string) {
  const header = `
    <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head><meta charset='utf-8'>${WORD_STYLES}</head><body>
    <div class="export-report">
  `;
  const copy = element.cloneNode(true) as HTMLElement;
  copy.querySelectorAll(`[${EXPORT_EXCLUDE_ATTR}]`).forEach((el) => el.remove());
  const sourceHTML = header + copy.innerHTML + '</div></body></html>';

  const blob = new Blob(['﻿', sourceHTML], { type: 'application/msword' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
