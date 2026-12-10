import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { signOut } from 'firebase/auth';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileSpreadsheet,
  LayoutDashboard,
  Pencil,
  RefreshCw,
  Send,
  UserCheck,
  Users,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  cancelSiteDemand,
  fetchAllUsers,
  fetchCoordinatorSitesPage,
  fetchDashboardCounts,
  updateSiteDemand,
} from '../services/firestoreService';
import type {
  DashboardCounts,
  SiteFilters,
  SiteRecord,
  StatusFilterOption,
  UserProfile,
} from '../types';
import { exportSitesToExcel } from '../utils/excel';
import {
  formatFirebaseErrorMessage,
  formatTimestampBR,
  formatYMDToBR,
  getTodayLocalYMD,
  isSiteOverdue,
  isValidHttpUrl,
  matchesMultiSiteSearch,
  parseMultiSiteSearch,
} from '../utils/formatters';
import { AppShell, type NavItem, type NotificationItem } from './AppShell';
import { CollaboratorDemandsView } from './CollaboratorDemandsView';
import {
  DashboardOverview,
  type DashboardSecondaryCardKey,
} from './DashboardOverview';
import { DemandSitesView } from './DemandSitesView';
import { ImportExcelView } from './ImportExcelView';
import { ConfirmModal, FeedbackBanner, Modal } from './Modal';
import { MultiSearchInput } from './MultiSearchInput';
import { StatusTag } from './StatusTag';
import { UsersManagementView } from './UsersManagementView';

type CoordinatorTab = 'painel' | 'demandar' | 'importar' | 'usuarios';
type DemandsSubMode = 'disponiveis' | 'por_colaborador';

interface CoordinatorDashboardProps {
  profile: UserProfile;
  connectionError: string | null;
}

const INITIAL_FILTERS: SiteFilters = {
  search: '',
  executorId: '',
  uf: '',
  cidade: '',
  projeto: '',
  detentora: '',
  prioridade: '',
  status: 'todos',
};

const PAGE_SIZE = 25;

export function CoordinatorDashboard({
  profile,
  connectionError,
}: CoordinatorDashboardProps) {
  const [activeTab, setActiveTab] = useState<CoordinatorTab>('painel');
  const [demandsMode, setDemandsMode] = useState<DemandsSubMode>('disponiveis');
  const [demandsRefreshSignal, setDemandsRefreshSignal] = useState(0);
  const sitesSectionRef = useRef<HTMLDivElement | null>(null);

  const [sites, setSites] = useState<SiteRecord[]>([]);
  const [lastDoc, setLastDoc] =
    useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingSites, setLoadingSites] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [counts, setCounts] = useState<DashboardCounts>({
    total: 0,
    semDemanda: 0,
    talonPendente: 0,
    talonEntregue: 0,
    tssrPendente: 0,
    tssrEntregue: 0,
    atrasados: 0,
  });
  const [indexWarning, setIndexWarning] = useState<string | null>(null);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [filters, setFilters] = useState<SiteFilters>(INITIAL_FILTERS);
  const [currentPage, setCurrentPage] = useState(1);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Modal de edição / cancelamento de demanda
  const [editingSite, setEditingSite] = useState<SiteRecord | null>(null);
  const [editExecutorId, setEditExecutorId] = useState('');
  const [editLinkVistoria, setEditLinkVistoria] = useState('');
  const [editPlanEntrega, setEditPlanEntrega] = useState('');
  const [savingDemand, setSavingDemand] = useState(false);
  const [confirmCancelSite, setConfirmCancelSite] = useState<SiteRecord | null>(
    null
  );
  const [cancelingDemand, setCancelingDemand] = useState(false);

  const refreshUsers = useCallback(async () => {
    const list = await fetchAllUsers();
    setUsers(list);
  }, []);

  const refreshDashboard = useCallback(async () => {
    setLoadingSites(true);
    setError(null);
    try {
      const [sitesRes, usersRes] = await Promise.allSettled([
        fetchCoordinatorSitesPage({ pageSize: 1000 }),
        fetchAllUsers(),
      ]);

      const errorMessages: string[] = [];
      let loadedSites: SiteRecord[] = [];

      if (sitesRes.status === 'fulfilled') {
        loadedSites = sitesRes.value.sites;
        setSites(sitesRes.value.sites);
        setLastDoc(sitesRes.value.lastDoc);
        setHasMore(sitesRes.value.hasMore);
        setCurrentPage(1);

        const countsRes = await fetchDashboardCounts(
          loadedSites,
          !sitesRes.value.hasMore
        );
        setCounts(countsRes.counts);
        setIndexWarning(countsRes.indexWarning || null);
      } else {
        errorMessages.push(
          `Sites: ${formatFirebaseErrorMessage(sitesRes.reason)}`
        );
      }

      if (usersRes.status === 'fulfilled') {
        setUsers(usersRes.value);
      } else {
        errorMessages.push(
          `Usuários: ${formatFirebaseErrorMessage(usersRes.reason)}`
        );
      }

      if (errorMessages.length > 0) {
        setError(errorMessages.join(' | '));
      }
      setDemandsRefreshSignal((n) => n + 1);
    } catch (err) {
      setError(formatFirebaseErrorMessage(err));
    } finally {
      setLoadingSites(false);
    }
  }, []);

  useEffect(() => {
    void refreshDashboard();
  }, [refreshDashboard]);

  async function handleLoadMoreSites() {
    if (!hasMore || !lastDoc) return;
    setLoadingMore(true);
    setError(null);
    try {
      const pageRes = await fetchCoordinatorSitesPage({
        pageSize: 1000,
        cursor: lastDoc,
      });
      setSites((prev) => {
        const existingIds = new Set(prev.map((s) => s.id));
        const additions = pageRes.sites.filter((s) => !existingIds.has(s.id));
        return [...prev, ...additions];
      });
      setLastDoc(pageRes.lastDoc);
      setHasMore(pageRes.hasMore);
    } catch (err) {
      setError(formatFirebaseErrorMessage(err));
    } finally {
      setLoadingMore(false);
    }
  }

  const collaborators = useMemo(
    () => users.filter((u) => u.active && u.role === 'colaborador'),
    [users]
  );

  // Opções únicas para os filtros
  const filterOptions = useMemo(() => {
    const ufs = new Set<string>();
    const cidades = new Set<string>();
    const projetos = new Set<string>();
    const detentoras = new Set<string>();
    const prioridades = new Set<string>();

    sites.forEach((s) => {
      if (s.uf) ufs.add(s.uf);
      if (s.cidade) cidades.add(s.cidade);
      if (s.projeto) projetos.add(s.projeto);
      if (s.detentora) detentoras.add(s.detentora);
      if (s.prioridadeHomero) prioridades.add(s.prioridadeHomero);
    });

    return {
      ufs: Array.from(ufs).sort(),
      cidades: Array.from(cidades).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      projetos: Array.from(projetos).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      detentoras: Array.from(detentoras).sort((a, b) =>
        a.localeCompare(b, 'pt-BR')
      ),
      prioridades: Array.from(prioridades).sort((a, b) =>
        a.localeCompare(b, 'pt-BR', { numeric: true })
      ),
    };
  }, [sites]);

  const todayYMD = getTodayLocalYMD();

  const filteredSites = useMemo(() => {
    const parsedSearch = parseMultiSiteSearch(filters.search);
    return sites.filter((site) => {
      if (filters.executorId === '__sem_demanda__' && site.executorId !== null) {
        return false;
      }
      if (
        filters.executorId &&
        filters.executorId !== '__sem_demanda__' &&
        site.executorId !== filters.executorId
      ) {
        return false;
      }
      if (filters.uf && site.uf !== filters.uf) return false;
      if (filters.cidade && site.cidade !== filters.cidade) return false;
      if (filters.projeto && site.projeto !== filters.projeto) return false;
      if (filters.detentora && site.detentora !== filters.detentora) return false;
      if (filters.prioridade && site.prioridadeHomero !== filters.prioridade) {
        return false;
      }

      const overdue = isSiteOverdue(site, todayYMD);
      switch (filters.status) {
        case 'sem_demanda':
          if (site.executorId !== null) return false;
          break;
        case 'demandado':
          if (site.executorId === null) return false;
          break;
        case 'talon_pendente':
          if (site.talonViewStatus !== 'Pendente') return false;
          break;
        case 'talon_entregue':
          if (site.talonViewStatus !== 'Entregue') return false;
          break;
        case 'tssr_pendente':
          if (site.tssrStatus !== 'Pendente') return false;
          break;
        case 'tssr_entregue':
          if (site.tssrStatus !== 'Entregue') return false;
          break;
        case 'atrasado':
          if (!overdue) return false;
          break;
        default:
          break;
      }

      return matchesMultiSiteSearch(site, parsedSearch, {
        includeExecutorName: true,
      });
    });
  }, [sites, filters, todayYMD]);

  const totalPages = Math.max(1, Math.ceil(filteredSites.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pagedSites = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredSites.slice(start, start + PAGE_SIZE);
  }, [filteredSites, safePage]);

  function updateFilter<K extends keyof SiteFilters>(key: K, value: SiteFilters[K]) {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setCurrentPage(1);
  }

  function applyStatusShortcut(status: StatusFilterOption) {
    setFilters((prev) => ({
      ...prev,
      status: prev.status === status ? 'todos' : status,
    }));
    setCurrentPage(1);
  }

  function openEditDemandModal(site: SiteRecord) {
    setEditingSite(site);
    setEditExecutorId(site.executorId || '');
    setEditLinkVistoria(site.linkVistoria || '');
    setEditPlanEntrega(site.planEntrega || '');
    setError(null);
  }

  async function handleSaveDemandEdit(e: FormEvent) {
    e.preventDefault();
    if (!editingSite) return;

    const executor = collaborators.find((u) => u.uid === editExecutorId);
    if (!executor) {
      setError('Selecione um colaborador ativo para atribuir o site.');
      return;
    }
    if (!isValidHttpUrl(editLinkVistoria)) {
      setError('Informe um link da vistoria válido (http:// ou https://).');
      return;
    }
    const trimmedPlan = editPlanEntrega.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedPlan)) {
      setError('Informe uma data de Plan entrega válida.');
      return;
    }

    setSavingDemand(true);
    setError(null);
    try {
      const executorChanged = editingSite.executorId !== executor.uid;
      await updateSiteDemand(editingSite.id, {
        executor,
        linkVistoria: editLinkVistoria,
        planEntrega: trimmedPlan,
        executorChanged,
      });
      setSuccess(
        `Demanda do site ${editingSite.siteId} atualizada para ${executor.name}.`
      );
      setEditingSite(null);
      await refreshDashboard();
    } catch (err) {
      setError(formatFirebaseErrorMessage(err));
    } finally {
      setSavingDemand(false);
    }
  }

  async function handleConfirmCancelDemand() {
    if (!confirmCancelSite) return;
    setCancelingDemand(true);
    setError(null);
    try {
      await cancelSiteDemand(confirmCancelSite.id);
      setSuccess(
        `Demanda do site ${confirmCancelSite.siteId} cancelada. O site voltou para a fila disponível.`
      );
      setConfirmCancelSite(null);
      setEditingSite(null);
      await refreshDashboard();
    } catch (err) {
      setError(formatFirebaseErrorMessage(err));
    } finally {
      setCancelingDemand(false);
    }
  }

  function scrollToSitesTable() {
    window.setTimeout(() => {
      sitesSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 50);
  }

  function handleViewPendingFromBanner() {
    setFilters((prev) => ({ ...prev, status: 'tssr_pendente' }));
    setCurrentPage(1);
    scrollToSitesTable();
  }

  function handleSecondaryCardClick(key: DashboardSecondaryCardKey) {
    applyStatusShortcut(key);
    scrollToSitesTable();
  }

  const navItems: NavItem[] = [
    {
      id: 'painel',
      label: 'Dashboard',
      icon: LayoutDashboard,
      count: counts.total,
    },
    {
      id: 'demandar',
      label: 'Demandas',
      icon: Send,
      count: counts.semDemanda,
    },
    {
      id: 'importar',
      label: 'Importar Excel',
      icon: FileSpreadsheet,
    },
    {
      id: 'usuarios',
      label: 'Usuários',
      icon: Users,
      count: users.length,
    },
  ];

  const notifications: NotificationItem[] = useMemo(() => {
    const items: NotificationItem[] = [];
    if (counts.atrasados > 0) {
      items.push({
        id: 'overdue',
        title: `${counts.atrasados} site(s) com Plan Entrega vencido`,
        description: 'Clique para filtrar os sites em atraso no Dashboard.',
        tone: 'danger',
        onClick: () => {
          setActiveTab('painel');
          setFilters((prev) => ({ ...prev, status: 'atrasado' }));
          setCurrentPage(1);
          scrollToSitesTable();
        },
      });
    }
    if (counts.semDemanda > 0) {
      items.push({
        id: 'undemanded',
        title: `${counts.semDemanda} site(s) sem executor`,
        description: 'Clique para abrir a fila de atribuição em Demandas.',
        tone: 'warning',
        onClick: () => setActiveTab('demandar'),
      });
    }
    if (counts.tssrPendente > 0) {
      items.push({
        id: 'tssr-pending',
        title: `${counts.tssrPendente} TSSR(s) Entrada pendente(s)`,
        description: 'Clique para listar todos os sites com TSSR pendente.',
        tone: 'info',
        onClick: () => {
          setActiveTab('painel');
          setFilters((prev) => ({ ...prev, status: 'tssr_pendente' }));
          setCurrentPage(1);
          scrollToSitesTable();
        },
      });
    }
    return items;
  }, [counts.atrasados, counts.semDemanda, counts.tssrPendente]);

  return (
    <>
      <AppShell
        profile={profile}
        navItems={navItems}
        activeNavId={activeTab}
        onSelectNav={(id) => setActiveTab(id as CoordinatorTab)}
        onSignOut={() => signOut(auth)}
        notifications={notifications}
      >
        {connectionError && (
          <FeedbackBanner type="error" message={connectionError} />
        )}
        {indexWarning && (
          <FeedbackBanner
            type="error"
            message={indexWarning}
            onDismiss={() => setIndexWarning(null)}
          />
        )}
        {error && (
          <FeedbackBanner
            type="error"
            message={error}
            onDismiss={() => setError(null)}
          />
        )}
        {success && (
          <FeedbackBanner
            type="success"
            message={success}
            onDismiss={() => setSuccess(null)}
          />
        )}

        {activeTab === 'painel' && (
          <div className="space-y-6">
            <DashboardOverview
              totalSites={counts.total}
              totalRecords={counts.totalRecords}
              tssrEntregues={counts.tssrEntregue}
              tssrPendentes={counts.tssrPendente}
              executoresAtivos={collaborators.length}
              talonPendentes={counts.talonPendente}
              talonEntregues={counts.talonEntregue}
              sitesSemExecutor={counts.semDemanda}
              planEntregaVencido={counts.atrasados}
              activeFilterKey={filters.status}
              onViewPendingClick={handleViewPendingFromBanner}
              onSecondaryCardClick={handleSecondaryCardClick}
            />

            {/* Busca, Ações e Filtros */}
            <div
              ref={sitesSectionRef}
              className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5 scroll-mt-20"
            >
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <MultiSearchInput
                  value={filters.search}
                  onChange={(val) => updateFilter('search', val)}
                  placeholder="Buscar ou colar vários Site Ids (ex: SN-KXCTK1 SN-KXCTK2)..."
                  className="flex-1 max-w-xl"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFilters(INITIAL_FILTERS);
                      setCurrentPage(1);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    Limpar filtros
                  </button>
                  <button
                    type="button"
                    onClick={refreshDashboard}
                    disabled={loadingSites}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${loadingSites ? 'animate-spin' : ''}`}
                    />
                    Atualizar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDemandsMode('por_colaborador');
                      setActiveTab('demandar');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <UserCheck className="h-3.5 w-3.5 text-[#009688]" />
                    Por Colaborador
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('importar')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-[#009688]" />
                    Importar Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => exportSitesToExcel(filteredSites)}
                    disabled={filteredSites.length === 0}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Exportar Excel ({filteredSites.length})
                  </button>
                </div>
              </div>

                <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-7">
                  <select
                    value={filters.executorId}
                    onChange={(e) => updateFilter('executorId', e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-slate-900 focus:outline-none"
                  >
                    <option value="">Todos executores</option>
                    <option value="__sem_demanda__">Sem demanda</option>
                    {users.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={filters.uf}
                    onChange={(e) => updateFilter('uf', e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-slate-900 focus:outline-none"
                  >
                    <option value="">Todas UFs</option>
                    {filterOptions.ufs.map((uf) => (
                      <option key={uf} value={uf}>
                        {uf}
                      </option>
                    ))}
                  </select>

                  <select
                    value={filters.cidade}
                    onChange={(e) => updateFilter('cidade', e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-slate-900 focus:outline-none"
                  >
                    <option value="">Todas cidades</option>
                    {filterOptions.cidades.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>

                  <select
                    value={filters.projeto}
                    onChange={(e) => updateFilter('projeto', e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-slate-900 focus:outline-none"
                  >
                    <option value="">Todos projetos</option>
                    {filterOptions.projetos.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>

                  <select
                    value={filters.detentora}
                    onChange={(e) => updateFilter('detentora', e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-slate-900 focus:outline-none"
                  >
                    <option value="">Todas detentoras</option>
                    {filterOptions.detentoras.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>

                  <select
                    value={filters.prioridade}
                    onChange={(e) => updateFilter('prioridade', e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-slate-900 focus:outline-none"
                  >
                    <option value="">Todas prioridades</option>
                    {filterOptions.prioridades.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>

                  <select
                    value={filters.status}
                    onChange={(e) =>
                      updateFilter('status', e.target.value as StatusFilterOption)
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-slate-900 focus:outline-none"
                  >
                    <option value="todos">Todos os status</option>
                    <option value="sem_demanda">Sem demanda</option>
                    <option value="demandado">Demandados</option>
                    <option value="talon_pendente">TalonView Pendente</option>
                    <option value="talon_entregue">TalonView Entregue</option>
                    <option value="tssr_pendente">TSSR Pendente</option>
                    <option value="tssr_entregue">TSSR Entregue</option>
                    <option value="atrasado">Atrasados</option>
                  </select>
                </div>
              </div>

              {/* Tabela de Sites */}
              <div className="rounded-xl border border-slate-200/80 bg-white overflow-hidden shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 text-xs text-slate-600">
                  <span className="tabular-nums">
                    Mostrando {pagedSites.length} de {filteredSites.length} site(s)
                    filtrado(s) ({sites.length} carregado(s) do banco)
                  </span>
                  {hasMore && (
                    <button
                      type="button"
                      onClick={handleLoadMoreSites}
                      disabled={loadingMore}
                      className="font-semibold text-slate-900 underline hover:text-slate-700"
                    >
                      {loadingMore
                        ? 'Carregando mais...'
                        : 'Carregar mais registros do Firestore'}
                    </button>
                  )}
                </div>

                {loadingSites ? (
                  <div className="p-10 text-center text-sm text-slate-500">
                    Carregando registros do Firestore...
                  </div>
                ) : pagedSites.length === 0 ? (
                  <div className="p-10 text-center space-y-3">
                    <p className="text-sm text-slate-500">
                      {sites.length === 0
                        ? 'Nenhum site cadastrado no sistema ainda.'
                        : 'Nenhum site encontrado para os filtros aplicados.'}
                    </p>
                    {sites.length === 0 && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('importar')}
                        className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        <FileSpreadsheet className="h-4 w-4" />
                        Importar primeira planilha Excel
                      </button>
                    )}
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
                            Localidade (Reg / UF / Cidade)
                          </th>
                          <th className="px-3 py-3 font-semibold whitespace-nowrap">
                            Projeto / Detentora / Tipo
                          </th>
                          <th className="px-3 py-3 font-semibold whitespace-nowrap">
                            Prioridade Homero
                          </th>
                          <th className="px-3 py-3 font-semibold whitespace-nowrap">
                            Plan entrega
                          </th>
                          <th className="px-3 py-3 font-semibold whitespace-nowrap">
                            Executor / Demanda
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
                        {pagedSites.map((site) => {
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
                                  {site.detentora || '-'} · {site.tipoDoc}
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
                                  {site.executorId
                                    ? formatYMDToBR(site.planEntrega)
                                    : '-'}
                                </span>
                                {overdue && (
                                  <div className="font-sans text-[11px] font-semibold text-red-700">
                                    Vencido
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-3 align-top">
                                {site.executorName ? (
                                  <div>
                                    <div className="font-medium text-slate-900">
                                      {site.executorName}
                                    </div>
                                    <div className="text-[11px] text-slate-500 tabular-nums">
                                      {formatTimestampBR(site.demandadoEm, true)}
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-slate-400">Sem demanda</span>
                                )}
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

                                  {site.executorId && (
                                    <button
                                      type="button"
                                      onClick={() => openEditDemandModal(site)}
                                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                                    >
                                      <Pencil className="h-3 w-3" />
                                      Editar demanda
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {totalPages > 1 && (
                  <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
                    <span className="tabular-nums">
                      Página {safePage} de {totalPages}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        disabled={safePage <= 1}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        Anterior
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setCurrentPage((p) => Math.min(totalPages, p + 1))
                        }
                        disabled={safePage >= totalPages}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        Próxima
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

      {activeTab === 'demandar' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white p-2 shadow-sm">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setDemandsMode('disponiveis')}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  demandsMode === 'disponiveis'
                    ? 'bg-[#009688] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Send className="h-3.5 w-3.5" />
                <span>Atribuir Novas Demandas</span>
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[11px] tabular-nums ${
                    demandsMode === 'disponiveis'
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {counts.semDemanda}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setDemandsMode('por_colaborador')}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                  demandsMode === 'por_colaborador'
                    ? 'bg-[#009688] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span>Demandados por Colaborador</span>
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[11px] tabular-nums ${
                    demandsMode === 'por_colaborador'
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {Math.max(0, (counts.totalRecords ?? counts.total) - counts.semDemanda)}
                </span>
              </button>
            </div>
          </div>

          {demandsMode === 'disponiveis' ? (
            <DemandSitesView
              users={users}
              onDemandSuccess={refreshDashboard}
            />
          ) : (
            <CollaboratorDemandsView
              users={users}
              refreshSignal={demandsRefreshSignal}
              onEditDemand={openEditDemandModal}
            />
          )}
        </div>
      )}

      {activeTab === 'importar' && (
        <ImportExcelView onImportComplete={refreshDashboard} />
      )}

      {activeTab === 'usuarios' && (
        <UsersManagementView
          currentUserId={profile.uid}
          users={users}
          onUsersChanged={refreshUsers}
        />
      )}
    </AppShell>

      {/* Modal Editar / Cancelar Demanda */}
      <Modal
        open={Boolean(editingSite)}
        onClose={() => setEditingSite(null)}
        title={`Gerenciar demanda — ${editingSite?.siteId || ''}`}
        subtitle={
          editingSite
            ? `${editingSite.projeto} · ${editingSite.tipoDoc}`
            : undefined
        }
      >
        {editingSite && (
          <form onSubmit={handleSaveDemandEdit} className="space-y-4">
            <div>
              <label
                htmlFor="edit-executor"
                className="block text-sm font-medium text-slate-700"
              >
                Executor (Colaborador)
              </label>
              <select
                id="edit-executor"
                value={editExecutorId}
                onChange={(e) => setEditExecutorId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                required
              >
                <option value="">Selecione um colaborador...</option>
                {collaborators.map((c) => (
                  <option key={c.uid} value={c.uid}>
                    {c.name} ({c.email})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="edit-link-vistoria"
                className="block text-sm font-medium text-slate-700"
              >
                Link da vistoria (http/https)
              </label>
              <input
                id="edit-link-vistoria"
                type="url"
                value={editLinkVistoria}
                onChange={(e) => setEditLinkVistoria(e.target.value)}
                placeholder="https://..."
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                required
              />
            </div>

            <div>
              <label
                htmlFor="edit-plan-entrega"
                className="block text-sm font-medium text-slate-700"
              >
                Plan entrega
              </label>
              <input
                id="edit-plan-entrega"
                type="date"
                value={editPlanEntrega}
                onChange={(e) => setEditPlanEntrega(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                required
              />
            </div>

            <div className="pt-3 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between border-t border-slate-200">
              <button
                type="button"
                onClick={() => setConfirmCancelSite(editingSite)}
                className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-sm font-medium text-red-700 hover:bg-red-100 whitespace-nowrap"
              >
                Cancelar demanda
              </button>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingSite(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Fechar
                </button>
                <button
                  type="submit"
                  disabled={savingDemand}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {savingDemand ? 'Salvando...' : 'Salvar alterações'}
                </button>
              </div>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(confirmCancelSite)}
        onClose={() => setConfirmCancelSite(null)}
        onConfirm={handleConfirmCancelDemand}
        loading={cancelingDemand}
        danger
        title="Cancelar demanda do site"
        message={`Deseja cancelar a demanda do site "${confirmCancelSite?.siteId}"? O executor, a data da demanda e o link da vistoria serão removidos e o site voltará a ficar disponível para demanda.`}
        confirmLabel="Confirmar cancelamento"
      />
    </>
  );
}
