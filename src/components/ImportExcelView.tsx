import { useRef, useState, type ChangeEvent } from 'react';
import type * as XLSX from 'xlsx';
import {
  Check,
  FileSpreadsheet,
  RotateCcw,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import {
  checkExistingDedupKeys,
  importNewSitesInBatches,
} from '../services/firestoreService';
import type { ImportPreviewSummary, ImportRowStatus } from '../types';
import {
  buildImportPreview,
  EXCEL_FIELDS,
  parseWorkbookSheet,
  readWorkbookFromArrayBuffer,
  type ColumnMapping,
  type ExcelFieldKey,
  type SheetHeaderOption,
} from '../utils/excel';
import { formatFirebaseErrorMessage, formatYMDToBR } from '../utils/formatters';
import { FeedbackBanner } from './Modal';

interface ImportExcelViewProps {
  onImportComplete: () => Promise<void>;
}

const STATUS_LABEL: Record<ImportRowStatus, string> = {
  new: 'Novo (será importado)',
  duplicate_db: 'Ignorado (já existe no sistema)',
  duplicate_sheet: 'Ignorado (repetido na planilha)',
  error: 'Erro na linha',
};

const STATUS_STYLE: Record<ImportRowStatus, string> = {
  new: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  duplicate_db: 'border-slate-200 bg-slate-100 text-slate-700',
  duplicate_sheet: 'border-amber-200 bg-amber-50 text-amber-800',
  error: 'border-red-200 bg-red-50 text-red-700',
};

export function ImportExcelView({ onImportComplete }: ImportExcelViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [rawHeaders, setRawHeaders] = useState<SheetHeaderOption[]>([]);
  const [headerRowNumber, setHeaderRowNumber] = useState<number>(1);
  const [columnMapping, setColumnMapping] = useState<ColumnMapping | null>(null);
  const [showMappingPanel, setShowMappingPanel] = useState<boolean>(false);
  const [ignoreHiddenRows, setIgnoreHiddenRows] = useState<boolean>(true);
  const [hiddenRowCount, setHiddenRowCount] = useState<number>(0);
  const [preview, setPreview] = useState<ImportPreviewSummary | null>(null);
  const [previewFilter, setPreviewFilter] = useState<'all' | ImportRowStatus>('all');
  const [analyzing, setAnalyzing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function analyzeSheet(
    wb: XLSX.WorkBook,
    sheetName: string,
    overrides?: Partial<ColumnMapping>,
    ignoreHidden = ignoreHiddenRows
  ) {
    setAnalyzing(true);
    setError(null);
    setSuccess(null);
    setPreview(null);

    try {
      const parsed = parseWorkbookSheet(wb, sheetName, overrides, {
        ignoreHiddenRows: ignoreHidden,
      });
      setRawHeaders(parsed.rawHeaders);
      setHeaderRowNumber(parsed.headerRowNumber);
      setColumnMapping(parsed.detectedMapping);
      setHiddenRowCount(parsed.hiddenRowCount);

      if (parsed.missingRequiredHeaders.length > 0) {
        setShowMappingPanel(true);
        setError(
          `Não foi possível localizar automaticamente as colunas obrigatórias na aba "${sheetName}": ${parsed.missingRequiredHeaders.join(', ')}. Ajuste o mapeamento abaixo ou verifique o cabeçalho da planilha.`
        );
        return;
      }

      if (parsed.rows.length === 0) {
        setError(`A aba "${sheetName}" não possui linhas de dados para importar.`);
        return;
      }

      const existingKeys = await checkExistingDedupKeys(parsed.uniqueDedupKeys);
      const summary = buildImportPreview(parsed, existingKeys);
      setPreview(summary);
      setPreviewFilter('all');
    } catch (err) {
      setError(formatFirebaseErrorMessage(err));
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const lower = file.name.toLowerCase();
    if (
      !lower.endsWith('.xlsx') &&
      !lower.endsWith('.xls') &&
      !lower.endsWith('.csv')
    ) {
      setError('Selecione uma planilha válida (.xlsx, .xls ou .csv).');
      return;
    }

    setError(null);
    setSuccess(null);
    setFileName(file.name);
    setColumnMapping(null);
    setRawHeaders([]);
    setShowMappingPanel(false);
    setIgnoreHiddenRows(true);
    setHiddenRowCount(0);

    try {
      const buffer = await file.arrayBuffer();
      const wb = readWorkbookFromArrayBuffer(buffer, file.name);
      if (wb.SheetNames.length === 0) {
        setError('A planilha não contém nenhuma aba.');
        return;
      }
      setWorkbook(wb);
      setSheetNames(wb.SheetNames);
      const firstSheet = wb.SheetNames[0];
      setSelectedSheet(firstSheet);
      await analyzeSheet(wb, firstSheet, undefined, true);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Erro ao ler o arquivo: ${err.message}`
          : 'Não foi possível ler o arquivo selecionado.'
      );
    }
  }

  async function handleSheetChange(sheetName: string) {
    setSelectedSheet(sheetName);
    setShowMappingPanel(false);
    setHiddenRowCount(0);
    if (workbook) {
      await analyzeSheet(workbook, sheetName, undefined, ignoreHiddenRows);
    }
  }

  async function handleColumnOverrideChange(
    field: ExcelFieldKey,
    value: string
  ) {
    if (!workbook || !selectedSheet || !columnMapping) return;
    const nextIdx = value === '' ? null : Number(value);
    const nextMapping: ColumnMapping = {
      ...columnMapping,
      [field]: Number.isNaN(nextIdx) ? null : nextIdx,
    };
    setColumnMapping(nextMapping);
    await analyzeSheet(workbook, selectedSheet, nextMapping, ignoreHiddenRows);
  }

  async function handleToggleIgnoreHiddenRows(nextIgnore: boolean) {
    setIgnoreHiddenRows(nextIgnore);
    if (workbook && selectedSheet) {
      await analyzeSheet(
        workbook,
        selectedSheet,
        columnMapping ?? undefined,
        nextIgnore
      );
    }
  }

  async function handleConfirmImport() {
    if (!preview) return;
    const newItems = preview.rows
      .filter((r) => r.status === 'new')
      .map((r) => r.data);

    if (newItems.length === 0) {
      setError('Não há novos sites para gravar nesta aba.');
      return;
    }

    setImporting(true);
    setError(null);
    try {
      const inserted = await importNewSitesInBatches(newItems);
      setSuccess(
        `Importação concluída: ${inserted} novo(s) site(s) adicionado(s). Nenhum registro existente foi alterado ou apagado.`
      );
      setPreview(null);
      setWorkbook(null);
      setFileName('');
      setSheetNames([]);
      setSelectedSheet('');
      setRawHeaders([]);
      setColumnMapping(null);
      setShowMappingPanel(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await onImportComplete();
    } catch (err) {
      setError(formatFirebaseErrorMessage(err));
    } finally {
      setImporting(false);
    }
  }

  function handleReset() {
    setWorkbook(null);
    setFileName('');
    setSheetNames([]);
    setSelectedSheet('');
    setRawHeaders([]);
    setColumnMapping(null);
    setShowMappingPanel(false);
    setPreview(null);
    setError(null);
    setSuccess(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  const visibleRows = preview
    ? preview.rows.filter((r) =>
        previewFilter === 'all' ? true : r.status === previewFilter
      )
    : [];

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Importar Planilha (Excel ou CSV)
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              A importação apenas acrescenta novos sites. Registros com mesmo{' '}
              <strong className="font-medium text-slate-800">
                Site Id + PROJETO + TIPO DE DOC
              </strong>{' '}
              são ignorados automaticamente.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {columnMapping && rawHeaders.length > 0 && (
              <button
                type="button"
                onClick={() => setShowMappingPanel((v) => !v)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <SlidersHorizontal className="h-4 w-4" />
                {showMappingPanel ? 'Ocultar colunas' : 'Mapear colunas'}
              </button>
            )}
            {fileName && (
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-4 w-4" />
                Limpar seleção
              </button>
            )}
          </div>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <label
            htmlFor="excel-upload"
            className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-6 py-8 text-center transition-colors hover:border-slate-400 hover:bg-slate-100/70"
          >
            <Upload className="h-7 w-7 text-slate-500" />
            <span className="mt-2.5 text-sm font-medium text-slate-900">
              {fileName
                ? fileName
                : 'Clique para selecionar arquivo .xlsx, .xls ou .csv'}
            </span>
            <span className="mt-1 text-xs text-slate-500">
              Somente as colunas cadastrais oficiais serão lidas; Plan entrega inicia em branco.
            </span>
            <input
              ref={fileInputRef}
              id="excel-upload"
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
            <p className="font-semibold text-slate-800">
              Colunas reconhecidas automaticamente:
            </p>
            <p className="mt-2 leading-relaxed">
              Oc Site Pre (sigla) · Enderecoid (END ID) · Site Id · Reg · UF ·
              Cidade (MUNICÍPIO) · PROJETO · DETENTORA (IMP Detentora) · TIPO DE
              DOC (Escopo) · Prioridade Homero (Prioridade)
            </p>
            <p className="mt-2 text-[11px] font-medium text-[#00796B]">
              A data de Plan entrega entra sempre em branco e é preenchida pelo
              coordenador no momento da demanda.
            </p>
            {sheetNames.length > 1 && (
              <div className="mt-4 border-t border-slate-200 pt-3">
                <label
                  htmlFor="sheet-select"
                  className="block text-xs font-semibold text-slate-800"
                >
                  Aba da planilha ({sheetNames.length} encontradas)
                </label>
                <select
                  id="sheet-select"
                  value={selectedSheet}
                  onChange={(e) => handleSheetChange(e.target.value)}
                  disabled={analyzing || importing}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  {sheetNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {showMappingPanel && columnMapping && rawHeaders.length > 0 && (
          <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Mapeamento das colunas da planilha
                </h3>
                <p className="text-xs text-slate-600">
                  Cabeçalho detectado na linha {headerRowNumber} da aba &quot;
                  {selectedSheet}&quot;. Altere qualquer vínculo caso sua planilha
                  use um título diferente.
                </p>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {EXCEL_FIELDS.map((field) => {
                const selectedVal =
                  columnMapping[field.key] === null
                    ? ''
                    : String(columnMapping[field.key]);
                return (
                  <div key={field.key}>
                    <label
                      htmlFor={`map-${field.key}`}
                      className="block text-xs font-medium text-slate-700"
                    >
                      {field.label}
                      {field.required && (
                        <span className="ml-1 text-red-600">*</span>
                      )}
                    </label>
                    <select
                      id={`map-${field.key}`}
                      value={selectedVal}
                      onChange={(e) =>
                        handleColumnOverrideChange(field.key, e.target.value)
                      }
                      disabled={analyzing || importing}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                    >
                      <option value="">(Não mapear / Vazio)</option>
                      {rawHeaders.map((h) => (
                        <option key={h.index} value={String(h.index)}>
                          Col. {h.index + 1}: {h.label}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {error && (
          <div className="mt-5">
            <FeedbackBanner
              type="error"
              message={error}
              onDismiss={() => setError(null)}
            />
          </div>
        )}

        {success && (
          <div className="mt-5">
            <FeedbackBanner
              type="success"
              message={success}
              onDismiss={() => setSuccess(null)}
            />
          </div>
        )}

        {analyzing && (
          <div className="mt-6 rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-600">
            Analisando linhas da planilha e verificando duplicidades no Firestore...
          </div>
        )}
      </div>

      {preview && (
        <div className="rounded-xl border border-slate-200/80 bg-white shadow-sm overflow-hidden">
          <div className="border-b border-slate-200 p-5 sm:p-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-2.5">
                <FileSpreadsheet className="h-5 w-5 text-[#009688]" />
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Prévia da Importação — Aba &quot;{selectedSheet}&quot;
                  </h3>
                  <p className="text-xs text-slate-500 tabular-nums">
                    Total analisado: {preview.totalRows} linha(s) · Cabeçalho na
                    linha {headerRowNumber}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleConfirmImport}
                disabled={importing || preview.newCount === 0}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#009688] px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#00796B] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Check className="h-4 w-4" />
                {importing
                  ? 'Gravando no Firestore...'
                  : `Confirmar e gravar ${preview.newCount} novo(s)`}
              </button>
            </div>

            {hiddenRowCount > 0 && (
              <div className="mt-4 flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between">
                <span>
                  {ignoreHiddenRows
                    ? `${hiddenRowCount} linha(s) oculta(s)/filtrada(s) no Excel foram ignoradas automaticamente.`
                    : `Incluindo ${hiddenRowCount} linha(s) que estão ocultas/filtradas no Excel.`}
                </span>
                <label className="inline-flex cursor-pointer items-center gap-2 font-medium whitespace-nowrap">
                  <input
                    type="checkbox"
                    checked={ignoreHiddenRows}
                    onChange={(e) => handleToggleIgnoreHiddenRows(e.target.checked)}
                    disabled={analyzing || importing}
                    className="h-4 w-4 rounded border-amber-400 text-slate-900"
                  />
                  Ignorar linhas ocultas do filtro
                </label>
              </div>
            )}

            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <button
                type="button"
                onClick={() => setPreviewFilter('new')}
                className={`rounded-lg border p-3 text-left transition-colors ${
                  previewFilter === 'new'
                    ? 'border-emerald-500 bg-emerald-50'
                    : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100'
                }`}
              >
                <div className="text-xs font-medium text-slate-600">Novos</div>
                <div className="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">
                  {preview.newCount}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPreviewFilter('duplicate_db')}
                className={`rounded-lg border p-3 text-left transition-colors ${
                  previewFilter === 'duplicate_db'
                    ? 'border-slate-500 bg-slate-100'
                    : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100'
                }`}
              >
                <div className="text-xs font-medium text-slate-600">
                  Já no sistema
                </div>
                <div className="mt-1 text-2xl font-bold text-slate-800 tabular-nums">
                  {preview.duplicateDbCount}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPreviewFilter('duplicate_sheet')}
                className={`rounded-lg border p-3 text-left transition-colors ${
                  previewFilter === 'duplicate_sheet'
                    ? 'border-amber-500 bg-amber-50'
                    : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100'
                }`}
              >
                <div className="text-xs font-medium text-slate-600">
                  Repetidos na planilha
                </div>
                <div className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">
                  {preview.duplicateSheetCount}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPreviewFilter('error')}
                className={`rounded-lg border p-3 text-left transition-colors ${
                  previewFilter === 'error'
                    ? 'border-red-500 bg-red-50'
                    : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100'
                }`}
              >
                <div className="text-xs font-medium text-slate-600">
                  Linhas com erro
                </div>
                <div className="mt-1 text-2xl font-bold text-red-700 tabular-nums">
                  {preview.errorCount}
                </div>
              </button>
            </div>

            {previewFilter !== 'all' && (
              <div className="mt-3">
                <button
                  type="button"
                  onClick={() => setPreviewFilter('all')}
                  className="text-xs font-medium text-slate-600 underline hover:text-slate-900"
                >
                  Mostrar todas as {preview.totalRows} linhas
                </button>
              </div>
            )}
          </div>

          <div className="max-h-[460px] overflow-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Linha</th>
                  <th className="px-3 py-2.5 font-semibold">Situação</th>
                  <th className="px-3 py-2.5 font-semibold">Oc Site Pre</th>
                  <th className="px-3 py-2.5 font-semibold">Enderecoid</th>
                  <th className="px-3 py-2.5 font-semibold">Site Id</th>
                  <th className="px-3 py-2.5 font-semibold">Reg / UF / Cidade</th>
                  <th className="px-3 py-2.5 font-semibold">PROJETO</th>
                  <th className="px-3 py-2.5 font-semibold">DETENTORA</th>
                  <th className="px-3 py-2.5 font-semibold">TIPO DE DOC</th>
                  <th className="px-3 py-2.5 font-semibold">Prioridade</th>
                  <th className="px-3 py-2.5 font-semibold">Plan entrega</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {visibleRows.slice(0, 200).map((row) => (
                  <tr
                    key={`${row.rowNumber}-${row.data.dedupKey}`}
                    className="hover:bg-slate-50"
                  >
                    <td className="px-3 py-2.5 font-mono text-slate-500 tabular-nums">
                      {row.rowNumber}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-block rounded border px-2 py-0.5 font-medium whitespace-nowrap ${STATUS_STYLE[row.status]}`}
                      >
                        {STATUS_LABEL[row.status]}
                      </span>
                      {row.errorReason && (
                        <div className="mt-1 text-red-700">{row.errorReason}</div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-700">
                      {row.data.ocSitePre || '-'}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-700">
                      {row.data.enderecoId || '-'}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-slate-900">
                      {row.data.siteId || '-'}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {row.data.reg || '-'} · {row.data.uf || '-'} /{' '}
                      {row.data.cidade || '-'}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">
                      {row.data.projeto || '-'}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">
                      {row.data.detentora || '-'}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">
                      {row.data.tipoDoc || '-'}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">
                      {row.data.prioridadeHomero || '-'}
                    </td>
                    <td className="px-3 py-2.5 text-slate-400">
                      {row.data.planEntrega
                        ? formatYMDToBR(row.data.planEntrega)
                        : 'Em branco'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visibleRows.length > 200 && (
              <div className="border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
                Exibindo as 200 primeiras linhas desta visualização. Todas as{' '}
                {preview.newCount} linhas novas serão gravadas ao confirmar.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
