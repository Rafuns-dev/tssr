import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  FileCheck2,
  Layers,
  UserCheck,
  UserX,
} from 'lucide-react';

export type DashboardSecondaryCardKey =
  | 'talon_pendente'
  | 'talon_entregue'
  | 'sem_demanda'
  | 'atrasado';

interface DashboardOverviewProps {
  totalSites: number;
  totalRecords?: number;
  tssrEntregues: number;
  tssrPendentes: number;
  executoresAtivos: number;
  talonPendentes: number;
  talonEntregues: number;
  sitesSemExecutor: number;
  planEntregaVencido: number;
  activeFilterKey?: string;
  onViewPendingClick: () => void;
  onSecondaryCardClick: (key: DashboardSecondaryCardKey) => void;
}

export function DashboardOverview({
  totalSites,
  totalRecords,
  tssrEntregues,
  tssrPendentes,
  executoresAtivos,
  talonPendentes,
  talonEntregues,
  sitesSemExecutor,
  planEntregaVencido,
  activeFilterKey,
  onViewPendingClick,
  onSecondaryCardClick,
}: DashboardOverviewProps) {
  return (
    <div className="space-y-5">
      {/* Banner com degradê escuro (verde-petróleo para azul-marinho) */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#0F766E] via-[#0B4F5C] to-[#0F172A] px-6 py-7 text-white shadow-sm sm:px-8 sm:py-8">
        <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-2xl">
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Visão Geral das Demandas TSSR
            </h1>
            <p className="mt-1.5 text-sm text-teal-50/90">
              Acompanhamento em tempo real dos sites importados, TalonView, prazos
              de entrega e status TSSR Entrada.
            </p>
          </div>
          <button
            type="button"
            onClick={onViewPendingClick}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#009688] px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#00796B] whitespace-nowrap shrink-0"
          >
            <span>Ver Pendentes</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </section>

      {/* 1ª Linha de Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Total de Sites
              </div>
              <div className="mt-2 text-3xl font-bold text-slate-900 tabular-nums">
                {totalSites}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
                {totalRecords !== undefined && totalRecords !== totalSites
                  ? `Por Site Id único · ${totalRecords} registros`
                  : 'Por Site Id único'}
              </div>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
              <Layers className="h-5 w-5" />
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                TSSR Entregues
              </div>
              <div className="mt-2 text-3xl font-bold text-emerald-600 tabular-nums">
                {tssrEntregues}
              </div>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                TSSR Pendentes
              </div>
              <div className="mt-2 text-3xl font-bold text-amber-600 tabular-nums">
                {tssrPendentes}
              </div>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Clock className="h-5 w-5" />
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Executores Ativos
              </div>
              <div className="mt-2 text-3xl font-bold text-[#009688] tabular-nums">
                {executoresAtivos}
              </div>
            </div>
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#009688]/10 text-[#009688]">
              <UserCheck className="h-5 w-5" />
            </div>
          </div>
        </div>
      </section>

      {/* 2ª Linha de Cards (Clicáveis — abrem a lista filtrada) */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => onSecondaryCardClick('talon_pendente')}
          className={`group rounded-xl border bg-white p-5 text-left shadow-sm transition-all hover:shadow-md ${
            activeFilterKey === 'talon_pendente'
              ? 'border-[#009688] ring-2 ring-[#009688]/20'
              : 'border-slate-200/80 hover:border-slate-300'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-600">
                TalonView Pendentes
              </div>
              <div className="mt-2 text-2xl font-bold text-amber-600 tabular-nums">
                {talonPendentes}
              </div>
              <div className="mt-1 text-[11px] font-medium text-slate-500 group-hover:text-[#009688]">
                Clique para filtrar
              </div>
            </div>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
              <Eye className="h-4 w-4" />
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onSecondaryCardClick('talon_entregue')}
          className={`group rounded-xl border bg-white p-5 text-left shadow-sm transition-all hover:shadow-md ${
            activeFilterKey === 'talon_entregue'
              ? 'border-[#009688] ring-2 ring-[#009688]/20'
              : 'border-slate-200/80 hover:border-slate-300'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-600">
                TalonView Entregues
              </div>
              <div className="mt-2 text-2xl font-bold text-emerald-600 tabular-nums">
                {talonEntregues}
              </div>
              <div className="mt-1 text-[11px] font-medium text-slate-500 group-hover:text-[#009688]">
                Clique para filtrar
              </div>
            </div>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <FileCheck2 className="h-4 w-4" />
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onSecondaryCardClick('sem_demanda')}
          className={`group rounded-xl border bg-white p-5 text-left shadow-sm transition-all hover:shadow-md ${
            activeFilterKey === 'sem_demanda'
              ? 'border-[#009688] ring-2 ring-[#009688]/20'
              : 'border-slate-200/80 hover:border-slate-300'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-600">
                Sites sem Executor
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-800 tabular-nums">
                {sitesSemExecutor}
              </div>
              <div className="mt-1 text-[11px] font-medium text-slate-500 group-hover:text-[#009688]">
                Clique para filtrar
              </div>
            </div>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
              <UserX className="h-4 w-4" />
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onSecondaryCardClick('atrasado')}
          className={`group rounded-xl border bg-white p-5 text-left shadow-sm transition-all hover:shadow-md ${
            activeFilterKey === 'atrasado'
              ? 'border-red-500 ring-2 ring-red-500/20'
              : 'border-slate-200/80 hover:border-red-300'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-slate-600">
                Plan Entrega Vencido
              </div>
              <div className="mt-2 text-2xl font-bold text-red-600 tabular-nums">
                {planEntregaVencido}
              </div>
              <div className="mt-1 text-[11px] font-medium text-slate-500 group-hover:text-red-600">
                Clique para filtrar
              </div>
            </div>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600">
              <AlertTriangle className="h-4 w-4" />
            </div>
          </div>
        </button>
      </section>
    </div>
  );
}
