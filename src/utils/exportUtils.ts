import * as XLSX from 'xlsx';
import { getTodayIST, getTimeIST } from './istDate';

export function maskPan(pan?: string): string {
  if (!pan) return '—';
  const clean = pan.trim().toUpperCase();
  if (clean.length <= 5) return clean;
  return `${'X'.repeat(clean.length - 5)}${clean.slice(-5)}`;
}

export function maskLast4(val?: string): string {
  if (!val) return '—';
  const digits = val.replace(/\s+/g, '');
  if (digits.length <= 4) return digits;
  return `XXXX-${digits.slice(-4)}`;
}

function escapeCsvCell(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportRowsToCsv(params: {
  filename: string;
  title: string;
  headers: string[];
  rows: Array<Array<string | number | boolean | null | undefined>>;
  onExportAudit?: (details: string) => void;
}): void {
  const { filename, title, headers, rows, onExportAudit } = params;
  const stamp = `AgResearch Labs · ${title} · Downloaded ${getTodayIST()} ${getTimeIST()} IST`;
  const lines = [
    escapeCsvCell(stamp),
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  onExportAudit?.(`Exported CSV ${link.download} (${rows.length} rows)`);
}

export function exportWorkbookToXlsx(params: {
  filename: string;
  title: string;
  sheets: Array<{
    sheetName: string;
    headers: string[];
    rows: Array<Array<string | number | boolean | null | undefined>>;
  }>;
  onExportAudit?: (details: string) => void;
}): void {
  const { filename, title, sheets, onExportAudit } = params;
  const wb = XLSX.utils.book_new();
  const stamp = `AgResearch Labs · ${title} · Exported ${getTodayIST()} ${getTimeIST()} IST`;

  sheets.forEach((sheet, idx) => {
    const aoa: Array<Array<string | number | boolean>> = [
      [stamp],
      [],
      sheet.headers,
      ...sheet.rows.map((r) => r.map((cell) => (cell === null || cell === undefined ? '' : cell))),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = sheet.headers.map((h, cIdx) => {
      const maxLen = Math.max(
        h.length,
        ...sheet.rows.map((r) => String(r[cIdx] ?? '').length),
        12
      );
      return { wch: Math.min(maxLen + 4, 42) };
    });
    const safeName = (sheet.sheetName || `Sheet${idx + 1}`).replace(/[\\/?*[\]]/g, '').slice(0, 31);
    XLSX.utils.book_append_sheet(wb, ws, safeName);
  });

  const finalName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, finalName);
  onExportAudit?.(`Exported Excel ${finalName} (${sheets.length} sheet(s))`);
}

export function downloadHolidayTemplateXlsx(): void {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ['Date (YYYY-MM-DD)', 'Holiday name', 'Applies to (All / Greenhouse / Farm 1 / Farm 2)'],
    ['2026-01-26', 'Republic Day', 'All'],
    ['2026-08-15', 'Independence Day', 'All'],
    ['2026-10-02', 'Gandhi Jayanti', 'All'],
    ['2026-11-08', 'Diwali', 'Greenhouse'],
  ]);
  ws['!cols'] = [{ wch: 22 }, { wch: 28 }, { wch: 44 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Holidays');
  XLSX.writeFile(wb, 'ARL_Holiday_Template.xlsx');
}

export interface ParsedHolidayRow {
  rowNumber: number;
  date: string;
  name: string;
  appliesToRaw: string;
  error?: string;
}

function normalizeExcelDate(raw: unknown): string {
  if (typeof raw === 'number') {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
    }
  }
  const str = String(raw ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  // Support DD/MM/YYYY or DD-MM-YYYY
  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return str;
}

export async function parseHolidaySpreadsheet(file: File): Promise<ParsedHolidayRow[]> {
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('Spreadsheet must be under 2 MB.');
  }
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) return [];
  const rawRows = XLSX.utils.sheet_to_json<Array<unknown>>(sheet, { header: 1, blankrows: false });
  if (rawRows.length === 0) return [];

  // Skip header row if first cell looks like text "Date"
  const firstCell = String(rawRows[0]?.[0] ?? '').toLowerCase();
  const startIdx = firstCell.includes('date') ? 1 : 0;

  return rawRows.slice(startIdx, startIdx + 500).map((row, i) => {
    const date = normalizeExcelDate(row[0]);
    const name = String(row[1] ?? '').trim();
    const appliesToRaw = String(row[2] ?? 'All').trim() || 'All';
    let error: string | undefined;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      error = 'Invalid date (use YYYY-MM-DD)';
    } else if (!name) {
      error = 'Missing holiday name';
    }
    return {
      rowNumber: startIdx + i + 1,
      date,
      name,
      appliesToRaw,
      error,
    };
  });
}

export function exportSvgElementToPng(svgEl: SVGSVGElement | null, filename: string): void {
  if (!svgEl) return;
  const serializer = new XMLSerializer();
  const svgStr = serializer.serializeToString(svgEl);
  const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.onload = () => {
    const rect = svgEl.getBoundingClientRect();
    const width = Math.max(rect.width || 800, 600);
    const height = Math.max(rect.height || 400, 320);
    const canvas = document.createElement('canvas');
    canvas.width = width * 2;
    canvas.height = height * 2;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(2, 2);
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob((pngBlob) => {
        if (!pngBlob) return;
        const pngUrl = URL.createObjectURL(pngBlob);
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = filename.endsWith('.png') ? filename : `${filename}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(pngUrl);
      }, 'image/png');
    }
    URL.revokeObjectURL(url);
  };
  img.src = url;
}
