import * as XLSX from 'xlsx';
import type {
  ImportPreviewRow,
  ImportPreviewSummary,
  ParsedSiteInput,
  SiteRecord,
} from '../types';
import {
  buildDedupKey,
  formatTimestampBR,
  formatYMDToBR,
  isSiteOverdue,
  normalizeHeader,
  normalizeText,
} from './formatters';

export type ExcelFieldKey =
  | 'ocSitePre'
  | 'enderecoId'
  | 'siteId'
  | 'reg'
  | 'uf'
  | 'cidade'
  | 'projeto'
  | 'detentora'
  | 'tipoDoc'
  | 'prioridadeHomero';

export interface ExcelFieldMeta {
  key: ExcelFieldKey;
  label: string;
  required: boolean;
}

export const EXCEL_FIELDS: ExcelFieldMeta[] = [
  { key: 'ocSitePre', label: 'Oc Site Pre (sigla)', required: false },
  { key: 'enderecoId', label: 'Enderecoid', required: false },
  { key: 'siteId', label: 'Site Id', required: true },
  { key: 'reg', label: 'Reg', required: false },
  { key: 'uf', label: 'UF', required: false },
  { key: 'cidade', label: 'Cidade', required: false },
  { key: 'projeto', label: 'PROJETO', required: true },
  { key: 'detentora', label: 'DETENTORA', required: false },
  { key: 'tipoDoc', label: 'TIPO DE DOC', required: false },
  { key: 'prioridadeHomero', label: 'Prioridade Homero', required: false },
];

export type ColumnMapping = Record<ExcelFieldKey, number | null>;

// Lista ordenada por prioridade de correspondência exata após normalização do cabeçalho
const HEADER_ALIASES: Record<ExcelFieldKey, string[]> = {
  ocSitePre: ['oc site pre sigla', 'oc site pre'],
  enderecoId: ['enderecoid', 'endereco id', 'end id'],
  siteId: ['site id', 'siteid'],
  reg: ['reg'],
  uf: ['uf'],
  cidade: ['cidade', 'municipio'],
  projeto: ['projeto'],
  detentora: ['detentora', 'imp detentora'],
  tipoDoc: ['tipo de doc', 'tipo doc', 'tipodoc', 'escopo'],
  prioridadeHomero: ['prioridade homero', 'prioridade', 'prioridade engenharia'],
};

function findBestHeaderMatch(normHeader: string): {
  field: ExcelFieldKey;
  priority: number;
} | null {
  if (!normHeader) return null;
  for (const field of EXCEL_FIELDS.map((f) => f.key)) {
    const aliases = HEADER_ALIASES[field];
    const idx = aliases.indexOf(normHeader);
    if (idx !== -1) {
      return { field, priority: idx };
    }
  }
  return null;
}

function isValidCalendarDate(y: number, m: number, d: number): boolean {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(y, m - 1, d);
  return (
    dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d
  );
}

const EMPTY_DATE_PLACEHOLDERS = new Set([
  '',
  '-',
  '--',
  '#n/d',
  '#n/a',
  'n/d',
  'n/a',
  'na',
  'sem data',
]);

export function parseExcelDateToYMD(rawValue: unknown): {
  ymd: string;
  valid: boolean;
} {
  if (rawValue === null || rawValue === undefined || rawValue === '') {
    return { ymd: '', valid: true };
  }

  if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
    const parsed = XLSX.SSF.parse_date_code(rawValue);
    if (!parsed || !parsed.y || !parsed.m || !parsed.d) {
      return { ymd: '', valid: false };
    }
    if (!isValidCalendarDate(parsed.y, parsed.m, parsed.d)) {
      return { ymd: '', valid: false };
    }
    const y = String(parsed.y).padStart(4, '0');
    const m = String(parsed.m).padStart(2, '0');
    const d = String(parsed.d).padStart(2, '0');
    return { ymd: `${y}-${m}-${d}`, valid: true };
  }

  if (rawValue instanceof Date && !Number.isNaN(rawValue.getTime())) {
    const y = String(rawValue.getFullYear()).padStart(4, '0');
    const m = String(rawValue.getMonth() + 1).padStart(2, '0');
    const d = String(rawValue.getDate()).padStart(2, '0');
    return { ymd: `${y}-${m}-${d}`, valid: true };
  }

  const text = normalizeText(rawValue);
  if (!text || EMPTY_DATE_PLACEHOLDERS.has(text.toLowerCase())) {
    return { ymd: '', valid: true };
  }

  // DD/MM/YYYY ou DD-MM-YYYY ou DD/MM/YY
  const brMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(text);
  if (brMatch) {
    const d = Number(brMatch[1]);
    const m = Number(brMatch[2]);
    let y = Number(brMatch[3]);
    if (brMatch[3].length === 2) {
      y += y >= 70 ? 1900 : 2000;
    }
    if (!isValidCalendarDate(y, m, d)) {
      return { ymd: '', valid: false };
    }
    return {
      ymd: `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      valid: true,
    };
  }

  // YYYY-MM-DD ou YYYY/MM/DD
  const isoMatch = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(text);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (!isValidCalendarDate(y, m, d)) {
      return { ymd: '', valid: false };
    }
    return {
      ymd: `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      valid: true,
    };
  }

  return { ymd: '', valid: false };
}

function decodeCsvText(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder('windows-1252').decode(bytes);
  }
  return text.replace(/^\uFEFF/, '');
}

function detectCsvDelimiter(text: string): string {
  const candidates = [';', ',', '\t'];
  const counts: Record<string, number> = { ';': 0, ',': 0, '\t': 0 };
  let inQuotes = false;
  let inspectedLines = 0;

  for (let i = 0; i < text.length && inspectedLines < 8; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (!inQuotes) {
      if (ch === '\n') {
        inspectedLines += 1;
      } else if (ch in counts) {
        counts[ch] += 1;
      }
    }
  }

  let best = ';';
  let bestCount = -1;
  for (const delim of candidates) {
    if (counts[delim] > bestCount) {
      bestCount = counts[delim];
      best = delim;
    }
  }
  return bestCount > 0 ? best : ',';
}

export function readWorkbookFromArrayBuffer(
  buffer: ArrayBuffer,
  fileName = ''
): XLSX.WorkBook {
  const isCsv = fileName.toLowerCase().endsWith('.csv');
  if (isCsv) {
    const text = decodeCsvText(buffer);
    const delimiter = detectCsvDelimiter(text);
    return XLSX.read(text, {
      type: 'string',
      FS: delimiter,
      raw: true,
    });
  }

  return XLSX.read(buffer, { type: 'array', cellDates: false });
}

export interface SheetHeaderOption {
  index: number;
  label: string;
}

export interface ParsedSheetResult {
  headerRowNumber: number;
  rawHeaders: SheetHeaderOption[];
  detectedMapping: ColumnMapping;
  missingRequiredHeaders: string[];
  hiddenRowCount: number;
  rows: Array<{ rowNumber: number; data: ParsedSiteInput; errorReason?: string }>;
  uniqueDedupKeys: string[];
}

export interface ParseSheetOptions {
  ignoreHiddenRows?: boolean;
}

function createEmptyMapping(): ColumnMapping {
  return {
    ocSitePre: null,
    enderecoId: null,
    siteId: null,
    reg: null,
    uf: null,
    cidade: null,
    projeto: null,
    detentora: null,
    tipoDoc: null,
    prioridadeHomero: null,
  };
}

export function parseWorkbookSheet(
  workbook: XLSX.WorkBook,
  sheetName: string,
  columnOverrides?: Partial<ColumnMapping>,
  options?: ParseSheetOptions
): ParsedSheetResult {
  const ignoreHiddenRows = options?.ignoreHiddenRows ?? true;
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) {
    throw new Error(`Aba "${sheetName}" não encontrada na planilha.`);
  }

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: true,
  });

  if (matrix.length === 0) {
    return {
      headerRowNumber: 1,
      rawHeaders: [],
      detectedMapping: createEmptyMapping(),
      missingRequiredHeaders: ['Site Id', 'PROJETO'],
      hiddenRowCount: 0,
      rows: [],
      uniqueDedupKeys: [],
    };
  }

  // Detecta a linha de cabeçalho entre as 15 primeiras linhas (preferindo linhas visíveis)
  const rowMeta = sheet['!rows'] || [];
  let headerRowIndex = 0;
  let bestMatchCount = -1;
  const maxScan = Math.min(matrix.length, 15);

  for (let i = 0; i < maxScan; i++) {
    const row = matrix[i] || [];
    const matched = new Set<ExcelFieldKey>();
    for (const cell of row) {
      const m = findBestHeaderMatch(normalizeHeader(cell));
      if (m) matched.add(m.field);
    }
    if (matched.size > bestMatchCount) {
      bestMatchCount = matched.size;
      headerRowIndex = i;
    }
  }

  const headerRow = matrix[headerRowIndex] || [];
  const rawHeaders: SheetHeaderOption[] = [];
  headerRow.forEach((cell, colIndex) => {
    const label = normalizeText(cell);
    if (label) {
      rawHeaders.push({ index: colIndex, label });
    }
  });

  // Mapeia priorizando aliases exatos (ex.: "Prioridade Homero" antes de "Prioridade")
  const detectedMapping = createEmptyMapping();
  const bestPriorityByField = new Map<ExcelFieldKey, number>();

  headerRow.forEach((cell, colIndex) => {
    const norm = normalizeHeader(cell);
    if (!norm) return;

    for (const fieldMeta of EXCEL_FIELDS) {
      const aliases = HEADER_ALIASES[fieldMeta.key];
      const aliasPriority = aliases.indexOf(norm);
      if (aliasPriority !== -1) {
        const currentBest = bestPriorityByField.get(fieldMeta.key);
        if (currentBest === undefined || aliasPriority < currentBest) {
          bestPriorityByField.set(fieldMeta.key, aliasPriority);
          detectedMapping[fieldMeta.key] = colIndex;
        }
      }
    }
  });

  if (columnOverrides) {
    for (const fieldMeta of EXCEL_FIELDS) {
      const key = fieldMeta.key;
      if (Object.prototype.hasOwnProperty.call(columnOverrides, key)) {
        const overrideVal = columnOverrides[key];
        detectedMapping[key] = overrideVal === undefined ? null : overrideVal;
      }
    }
  }

  const missingRequiredHeaders: string[] = [];
  if (detectedMapping.siteId === null) missingRequiredHeaders.push('Site Id');
  if (detectedMapping.projeto === null) missingRequiredHeaders.push('PROJETO');

  if (missingRequiredHeaders.length > 0) {
    return {
      headerRowNumber: headerRowIndex + 1,
      rawHeaders,
      detectedMapping,
      missingRequiredHeaders,
      hiddenRowCount: 0,
      rows: [],
      uniqueDedupKeys: [],
    };
  }

  const mappedIndices = Object.values(detectedMapping).filter(
    (idx): idx is number => idx !== null
  );

  const rows: Array<{
    rowNumber: number;
    data: ParsedSiteInput;
    errorReason?: string;
  }> = [];
  const uniqueKeys = new Set<string>();
  let hiddenRowCount = 0;

  for (let r = headerRowIndex + 1; r < matrix.length; r++) {
    const rawRow = matrix[r] || [];

    // Ignora linhas totalmente em branco nas colunas mapeadas
    const hasAnyValue = mappedIndices.some(
      (idx) => normalizeText(rawRow[idx]) !== ''
    );
    if (!hasAnyValue) continue;

    const isHidden = Boolean(rowMeta[r]?.hidden);
    if (isHidden) {
      hiddenRowCount += 1;
      if (ignoreHiddenRows) continue;
    }

    const getField = (field: ExcelFieldKey, maxLen: number): string => {
      const idx = detectedMapping[field];
      if (idx === null || idx === undefined) return '';
      return normalizeText(rawRow[idx]).slice(0, maxLen);
    };

    const ocSitePre = getField('ocSitePre', 100);
    const enderecoId = getField('enderecoId', 100);
    const siteId = getField('siteId', 100);
    const reg = getField('reg', 60);
    const uf = getField('uf', 20).toUpperCase();
    const cidade = getField('cidade', 120);
    const projeto = getField('projeto', 120);
    const detentora = getField('detentora', 120);
    const tipoDoc = getField('tipoDoc', 100);
    const prioridadeHomero = getField('prioridadeHomero', 60);

    const dedupKey = buildDedupKey(siteId, projeto, tipoDoc);

    const errors: string[] = [];
    if (!siteId) errors.push('Site Id obrigatório');
    if (!projeto) errors.push('PROJETO obrigatório');

    // Plan entrega sempre inicia em branco na importação e é preenchido pelo coordenador na demanda
    const data: ParsedSiteInput = {
      ocSitePre,
      enderecoId,
      siteId,
      reg,
      uf,
      cidade,
      projeto,
      detentora,
      tipoDoc,
      prioridadeHomero,
      planEntrega: '',
      dedupKey,
    };

    if (errors.length === 0) {
      uniqueKeys.add(dedupKey);
    }

    rows.push({
      rowNumber: r + 1,
      data,
      errorReason: errors.length > 0 ? errors.join('; ') : undefined,
    });
  }

  return {
    headerRowNumber: headerRowIndex + 1,
    rawHeaders,
    detectedMapping,
    missingRequiredHeaders: [],
    hiddenRowCount,
    rows,
    uniqueDedupKeys: Array.from(uniqueKeys),
  };
}

export function buildImportPreview(
  parsed: ParsedSheetResult,
  existingDbKeys: Set<string>
): ImportPreviewSummary {
  const seenInSheet = new Set<string>();
  const previewRows: ImportPreviewRow[] = [];

  let newCount = 0;
  let duplicateDbCount = 0;
  let duplicateSheetCount = 0;
  let errorCount = 0;

  for (const row of parsed.rows) {
    if (row.errorReason) {
      errorCount += 1;
      previewRows.push({
        rowNumber: row.rowNumber,
        status: 'error',
        errorReason: row.errorReason,
        data: row.data,
      });
      continue;
    }

    if (existingDbKeys.has(row.data.dedupKey)) {
      duplicateDbCount += 1;
      previewRows.push({
        rowNumber: row.rowNumber,
        status: 'duplicate_db',
        data: row.data,
      });
      continue;
    }

    if (seenInSheet.has(row.data.dedupKey)) {
      duplicateSheetCount += 1;
      previewRows.push({
        rowNumber: row.rowNumber,
        status: 'duplicate_sheet',
        data: row.data,
      });
      continue;
    }

    seenInSheet.add(row.data.dedupKey);
    newCount += 1;
    previewRows.push({
      rowNumber: row.rowNumber,
      status: 'new',
      data: row.data,
    });
  }

  return {
    totalRows: parsed.rows.length,
    newCount,
    duplicateDbCount,
    duplicateSheetCount,
    errorCount,
    rows: previewRows,
  };
}

export function exportSitesToExcel(
  sites: SiteRecord[],
  fileNamePrefix = 'demanda-tssr-entrada'
): void {
  const rows = sites.map((site) => ({
    'Oc Site Pre (sigla)': site.ocSitePre,
    Enderecoid: site.enderecoId,
    'Site Id': site.siteId,
    Reg: site.reg,
    UF: site.uf,
    Cidade: site.cidade,
    PROJETO: site.projeto,
    DETENTORA: site.detentora,
    'TIPO DE DOC': site.tipoDoc,
    'Prioridade Homero': site.prioridadeHomero,
    'Plan entrega': site.executorId ? formatYMDToBR(site.planEntrega) : '-',
    Executor: site.executorName || 'Sem demanda',
    'Data da demanda': formatTimestampBR(site.demandadoEm, true),
    'Link da vistoria': site.linkVistoria || '',
    'TalonView Status': site.talonViewStatus,
    'TalonView Data': formatTimestampBR(site.talonViewData, true),
    'TSSR Entrada Status': site.tssrStatus,
    'TSSR Entrada Data': formatTimestampBR(site.tssrData, true),
    'Link do projeto': site.linkProjeto || '',
    Atrasado: isSiteOverdue(site) ? 'Sim' : 'Não',
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Sites TSSR');

  const now = new Date();
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  XLSX.writeFile(workbook, `${fileNamePrefix}-${stamp}.xlsx`);
}
