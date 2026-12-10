import { useMemo, type ClipboardEvent } from 'react';
import { Search, X } from 'lucide-react';
import { parseMultiSiteSearch } from '../utils/formatters';

interface MultiSearchInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
}

export function MultiSearchInput({
  value,
  onChange,
  placeholder = 'Buscar ou colar vários Site Ids (separados por espaço, vírgula ou linha)...',
  className = '',
  inputClassName = '',
}: MultiSearchInputProps) {
  const tokenCount = useMemo(
    () => parseMultiSiteSearch(value).tokens.length,
    [value]
  );

  function handlePaste(e: ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData('text');
    if (/[\r\n\t]/.test(pasted)) {
      e.preventDefault();
      const normalized = pasted.replace(/[\r\n\t]+/g, ' ').trim();
      const input = e.currentTarget;
      const start = input.selectionStart ?? input.value.length;
      const end = input.selectionEnd ?? input.value.length;
      const before = input.value.slice(0, start);
      const after = input.value.slice(end);
      const spacerBefore = before && !/\s$/.test(before) ? ' ' : '';
      const spacerAfter = after && !/^\s/.test(after) ? ' ' : '';
      onChange(
        `${before}${spacerBefore}${normalized}${spacerAfter}${after}`.trimStart()
      );
    }
  }

  return (
    <div className={`relative ${className}`}>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onPaste={handlePaste}
        placeholder={placeholder}
        className={`w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 ${
          value ? (tokenCount > 1 ? 'pr-28' : 'pr-8') : 'pr-3'
        } text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#009688] focus:outline-none focus:ring-2 focus:ring-[#009688]/15 ${inputClassName}`}
      />
      {value && (
        <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
          {tokenCount > 1 && (
            <span className="rounded bg-[#009688]/10 px-1.5 py-0.5 text-[11px] font-semibold text-[#00796B] tabular-nums">
              {tokenCount} cód.
            </span>
          )}
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label="Limpar busca"
            title="Limpar busca"
            className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
