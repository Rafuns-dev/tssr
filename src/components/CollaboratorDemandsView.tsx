import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Download,
  ExternalLink,
  Pencil,
  RefreshCw,
  Search,
  UserCheck,
  Users,
} from 'lucide-react';
import { fetchAllDemandedSites } from '../services/firestoreService';
import type { SiteRecord, UserProfile } from '../types';
import { exportSitesToExcel } from '../utils/excel';
import {
  formatFirebaseErrorMessage,
  formatTimestampBR,
  formatYMDToBR,
  getTodayLocalYMD,
  isSiteOverdue,
  isValidHttpUrl,
  matchesMultiSiteSearch,
  normalizeKeyPart,
  parseMultiSiteSearch,
} from '../utils/formatters';
import { FeedbackBanner } from './Modal';
import { MultiSearchInput } from './MultiSearchInput';
import { StatusTag } from './StatusTag';

type CollaboratorStatusFilter =
  | 'todos'
  | 'tssr_pendente'
  | 'tssr_entregue'
  | 'talon_pendente'
  | 'talon_entregue'
  | 'atrasado';

interface CollaboratorGroup {
  uid: string;
  name: string;
  email: string;
  active: boolean;
  sites: SiteRecord[];
  uniqueSitesCount: number;
  tssrPendentes: number;
  tssrEntregues: number;
  talonPendentes: number;
  atrasados: number;
}

interface CollaboratorDemandsViewProps {
  users: UserProfile[];
  refreshSignal?: number;
  onEditDemand: (site: SiteRecord) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'C';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function CollaboratorDemandsView({
  users,
  refreshSignal = 0,
  onEditDemand,
}: CollaboratorDemandsViewProps) {
  const [demandedSites, setDemandedSites] = useState<SiteRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedUid, setSelectedUid] = useState<string>('');
  const [collaboratorSearch, setCollaboratorSearch] = useState('');
  const [siteSearch, setSiteSearch] = useState('');
  const [statusFilter, setStatusFilter] =
    useState<CollaboratorStatusFilter>('todos');

  const loadDemandedSites = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchAllDemandedSites(2500);
      setDemandedSites(list);
    } catch (err) {
      setError(formatFirebaseErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDemandedSites();
  }, [loadDemandedSites, refreshSignal]);

  const todayYMD = getTodayLocalYMD();

  const groups = useMemo<CollaboratorGroup[]>(() => {
    const byUid = new Map<string, CollaboratorGroup>();

    users
      .filter((u) => u.role === 'colaborador')
      .forEach((u) => {
        byUid.set(u.uid, {
          uid: u.uid,
          name: u.name,
          email: u.email,
          active: u.active,
          sites: [],
          uniqueSitesCount: 0,
          tssrPendentes: 0,
          tssrEntregues: 0,
          talonPendentes: 0,
          atrasados: 0,
        });
      });

    demandedSites.forEach((site) => {
      if (!site.executorId) return;
      const existing = byUid.get(site.executorId);
      const userMatch = users.find((u) => u.uid === site.executorId);

      const group: CollaboratorGroup = existing || {
        uid: site.executorId,
        name: userMatch?.name || site.executorName || 'Colaborador',
        email: userMatch?.email || site.executorEmail || '-',
        active: userMatch ? userMatch.active : true,
        sites: [],
        uniqueSitesCount: 0,
        tssrPendentes: 0,
        tssrEntregues: 0,
        talonPendentes: 0,
        atrasados: 0,
      };

      group.sites.push(site);
      if (site.tssrStatus === 'Pendente') group.tssrPendentes += 1;
      if (site.tssrStatus === 'Entregue') group.tssrEntregues += 1;
      if (site.talonViewStatus === 'Pendente') group.talonPendentes += 1;
      if (isSiteOverdue(site, todayYMD)) group.atrasados += 1;

      byUid.set(site.executorId, group);
    });

    const list = Array.from(byUid.values()).map((g) => ({
      ...g,
      uniqueSitesCount: new Set(
        g.sites.map((s) => normalizeKeyPart(s.siteId)).filter(Boolean)
      ).size,
    }));

    return list.sort((a, b) => {
      if (b.sites.length !== a.sites.length) {
        return b.sites.length - a.sites.length;
      }
      if (a.active !== b.active) return a.active ? -1 : 1;
      return a.name.localeCompare(b.name, 'pt-BR');
    });
  }, [users, demandedSites, todayYMD]);

  const filteredGroups = useMemo(() => {
    const q = collaboratorSearch.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter(
      (g) =>
        g.name.toLowerCase().includes(q) || g.email.toLowerCase().includes(q)
    );
  }, [groups, collaboratorSearch]);

  useEffect(() => {
    if (groups.length === 0) {
      setSelectedUid('');
      return;
    }
    const stillExists = groups.some((g) => g.uid === selectedUid);
    if (!selectedUid || !stillExists) {
      const firstWithSites = groups.find((g) => g.sites.length > 0);
      setSelectedUid((firstWithSites || groups[0]).uid);
    }
  }, [groups, selectedUid]);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.uid === selectedUid) || null,
    [groups, selectedUid]
  );

  const filteredSites = useMemo(() => {
    if (!selectedGroup) return [];
    const parsedSearch = parseMultiSiteSearch(siteSearch);
    return selectedGroup.sites.filter((site) => {
      const overdue = isSiteOverdue(site, todayYMD);
      switch (statusFilter) {
        case 'tssr_pendente':
          if (site.tssrStatus !== 'Pendente') return false;
          break;
        case 'tssr_entregue':
          if (site.tssrStatus !== 'Entregue') return false;
          break;
        case 'talon_pendente':
          if (site.talonViewStatus !== 'Pendente') return false;
          break;
        case 'talon_entregue':
          if (site.talonViewStatus !== 'Entregue') return false;
          break;
        case 'atrasado':
          if (!overdue) return false;
          break;
        default:
          break;
      }

      return matchesMultiSiteSearch(site, parsedSearch, { includeUf: true });
    });
  }, [selectedGroup, siteSearch, statusFilter, todayYMD]);

  return (
    <div className="space-y-5">
      {error && (
        <FeedbackBanner
          type="error"
          message={error}
          onDismiss={() => setError(null)}
        />
      )}

      {/* Cabeçalho e Lista de Colaboradores */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Sites Demandados por Colaborador
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              Selecione um colaborador para visualizar os sites atribuídos,
              prazos de entrega e status. ({demandedSites.length} demanda(s)
              ativa(s) no sistema)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={collaboratorSearch}
                onChange={(e) => setCollaboratorSearch(e.target.value)}
                placeholder="Filtrar colaborador..."
                className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#009688] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={loadDemandedSites}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              />
              Atualizar
            </button>
          </div>
        </div>

        {loading && demandedSites.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">
            Carregando demandas por colaborador...
          </div>
        ) : filteredGroups.length === 0 ? (
          <div className="py-8 text-center text-sm text-slate-500">
            Nenhum colaborador encontrado.
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredGroups.map((group) => {
              const selected = group.uid === selectedUid;
              return (
                <button
                  key={group.uid}
                  type="button"
                  onClick={() => {
                    setSelectedUid(group.uid);
                    setSiteSearch('');
                    setStatusFilter('todos');
                  }}
                  className={`flex flex-col justify-between rounded-xl border p-4 text-left transition-all ${
                    selected
                      ? 'border-[#009688] bg-[#009688]/5 ring-2 ring-[#009688]/20 shadow-xs'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          selected
                            ? 'bg-[#009688] text-white'
                            : 'bg-[#0F172A] text-white'
                        }`}
                      >
                        {getInitials(group.name)}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-slate-900">
                          {group.name}
                        </div>
                        <div className="truncate text-[11px] text-slate-500">
                          {group.email}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-lg px-2 py-0.5 text-xs font-bold tabular-nums ${
                        selected
                          ? 'bg-[#009688] text-white'
                          : 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      {group.uniqueSitesCount}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-100 pt-2.5 text-[11px] tabular-nums">
                    <span className="font-medium text-amber-700">
                      TSSR Pend.: {group.tssrPendentes}
                    </span>
                    <span className="font-medium text-emerald-700">
                      Entregues: {group.tssrEntregues}
                    </span>
                    {group.atrasados > 0 && (
                      <span className="font-semibold text-red-600">
                        Vencidos: {group.atrasados}
                      </span>
                    )}
                    {!group.active && (
                      <span className="font-medium text-slate-500">
                        (Inativo)
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Detalhe do Colaborador Selecionado */}
      {selectedGroup && (
        <div className="rounded-xl border border-slate-200/80 bg-white overflow-hidden shadow-sm">
          <div className="border-b border-slate-200 p-4 sm:p-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#009688]/10 text-[#009688]">
                  <UserCheck className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900 truncate">
                      {selectedGroup.name}
                    </h3>
                    {!selectedGroup.active && (
                      <span className="rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                        Inativo
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 truncate">
                    {selectedGroup.email} ·{' '}
                    <span className="font-semibold text-slate-700 tabular-nums">
                      {selectedGroup.uniqueSitesCount} site(s) único(s)
                    </span>
                    {selectedGroup.sites.length !==
                      selectedGroup.uniqueSitesCount &&
                      ` (${selectedGroup.sites.length} registros)`}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                <span className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800">
                  TSSR Pendentes: {selectedGroup.tssrPendentes}
                </span>
                <span className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-800">
                  TSSR Entregues: {selectedGroup.tssrEntregues}
                </span>
                <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-semibold text-slate-700">
                  TalonView Pend.: {selectedGroup.talonPendentes}
                </span>
                {selectedGroup.atrasados > 0 && (
                  <span className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 font-semibold text-red-700">
                    Vencidos: {selectedGroup.atrasados}
                  </span>
                )}
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center">
                <MultiSearchInput
                  value={siteSearch}
                  onChange={setSiteSearch}
                  placeholder="Buscar ou colar vários Site Ids..."
                  className="flex-1 max-w-md"
                  inputClassName="text-xs"
                />
                <select
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as CollaboratorStatusFilter)
                  }
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#009688] focus:outline-none"
                >
                  <option value="todos">Todos os status</option>
                  <option value="tssr_pendente">TSSR Pendente</option>
                  <option value="tssr_entregue">TSSR Entregue</option>
                  <option value="talon_pendente">TalonView Pendente</option>
                  <option value="talon_entregue">TalonView Entregue</option>
                  <option value="atrasado">Plan Entrega Vencido</option>
                </select>
              </div>

              <button
                type="button"
                onClick={() => exportSitesToExcel(filteredSites)}
                disabled={filteredSites.length === 0}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                Exportar Excel ({filteredSites.length})
              </button>
            </div>
          </div>

          {filteredSites.length === 0 ? (
            <div className="p-10 text-center">
              <Users className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm text-slate-500">
                {selectedGroup.sites.length === 0
                  ? `${selectedGroup.name} ainda não possui sites demandados.`
                  : 'Nenhum site demandado encontrado para os filtros aplicados.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-3 font-semibold whitespace-nowrap">
                      Site Id / Oc Pre
                    </th>
                    <th className="px-3 py-3 font-semibold whitespace-nowrap">
                      Enderecoid
                    </th>
                    <th className="px-3 py-3 font-semibold whitespace-nowrap">
                      UF / Cidade
                    </th>
                    <th className="px-3 py-3 font-semibold whitespace-nowrap">
                      Projeto / Tipo
                    </th>
                    <th className="px-3 py-3 font-semibold whitespace-nowrap">
                      Prioridade
                    </th>
                    <th className="px-3 py-3 font-semibold whitespace-nowrap">
                      Plan entrega
                    </th>
                    <th className="px-3 py-3 font-semibold whitespace-nowrap">
                      Demandado em
                    </th>
                    <th className="px-3 py-3 font-semibold whitespace-nowrap">
                      TalonView
                    </th>
                    <th className="px-3 py-3 font-semibold whitespace-nowrap">
                      TSSR Entrada
                    </th>
                    <th className="px-3 py-3 font-semibold whitespace-nowrap text-right">
                      Links / Ações
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredSites.map((site) => {
                    const overdue = isSiteOverdue(site, todayYMD);
                    return (
                      <tr
                        key={site.id}
                        className={
                          overdue
                            ? 'bg-red-50/60 hover:bg-red-50'
                            : 'hover:bg-slate-50/70'
                        }
                      >
                        <td className="px-3 py-3 align-top">
                          <div className="font-semibold text-slate-900">
                            {site.siteId}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {site.ocSitePre || '-'}
                          </div>
                        </td>
                        <td className="px-3 py-3 align-top font-mono text-slate-700">
                          {site.enderecoId || '-'}
                        </td>
                        <td className="px-3 py-3 align-top text-slate-700">
                          <div>
                            {site.uf || '-'} · {site.cidade || '-'}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Reg: {site.reg || '-'}
                          </div>
                        </td>
                        <td className="px-3 py-3 align-top text-slate-700">
                          <div className="font-medium text-slate-900">
                            {site.projeto}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {site.detentora || '-'}
                            {site.tipoDoc ? ` · ${site.tipoDoc}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-3 align-top text-slate-800">
                          {site.prioridadeHomero || '-'}
                        </td>
                        <td className="px-3 py-3 align-top font-mono tabular-nums">
                          <span
                            className={
                              overdue
                                ? 'font-bold text-red-700'
                                : 'text-slate-700'
                            }
                          >
                            {formatYMDToBR(site.planEntrega)}
                          </span>
                          {overdue && (
                            <div className="font-sans text-[11px] font-semibold text-red-700">
                              Vencido
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 align-top text-slate-600 tabular-nums whitespace-nowrap">
                          {formatTimestampBR(site.demandadoEm, true)}
                        </td>
                        <td className="px-3 py-3 align-top">
                          <StatusTag status={site.talonViewStatus} />
                          {site.talonViewData && (
                            <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
                              {formatTimestampBR(site.talonViewData, true)}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 align-top">
                          <StatusTag
                            status={site.tssrStatus}
                            overdue={overdue}
                          />
                          {site.tssrData && (
                            <div className="mt-1 text-[11px] text-slate-500 tabular-nums">
                              {formatTimestampBR(site.tssrData, true)}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 align-top text-right">
                          <div className="flex flex-col items-end gap-1.5">
                            {site.tssrStatus === 'Entregue' &&
                              site.linkProjeto &&
                              isValidHttpUrl(site.linkProjeto) && (
                                <a
                                  href={site.linkProjeto}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                  Baixar link do projeto
                                </a>
                              )}

                            {site.linkVistoria &&
                              isValidHttpUrl(site.linkVistoria) && (
                                <a
                                  href={site.linkVistoria}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 underline hover:text-slate-900 whitespace-nowrap"
                                >
                                  Ver vistoria
                                </a>
                              )}

                            <button
                              type="button"
                              onClick={() => onEditDemand(site)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                            >
                              <Pencil className="h-3 w-3" />
                              Editar demanda
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
