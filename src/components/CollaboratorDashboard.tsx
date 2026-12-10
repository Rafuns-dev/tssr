import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { signOut } from 'firebase/auth';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  LayoutDashboard,
  LayoutGrid,
  RefreshCw,
  Table2,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  fetchCollaboratorSites,
  updateTalonViewStatus,
  updateTssrStatus,
} from '../services/firestoreService';
import type { SiteRecord, UserProfile } from '../types';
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
import { AppShell, type NavItem, type NotificationItem } from './AppShell';
import {
  DashboardOverview,
  type DashboardSecondaryCardKey,
} from './DashboardOverview';
import { ConfirmModal, FeedbackBanner, Modal } from './Modal';
import { MultiSearchInput } from './MultiSearchInput';
import { StatusTag } from './StatusTag';

interface CollaboratorDashboardProps {
  profile: UserProfile;
  connectionError: string | null;
}

type CollabTab = 'dashboard' | 'minhas_demandas';
type CollabFilter =
  | 'todos'
  | 'pendentes'
  | 'entregues'
  | 'talon_pendente'
  | 'talon_entregue'
  | 'atrasados';
type ViewMode = 'cards' | 'table';

export function CollaboratorDashboard({
  profile,
  connectionError,
}: CollaboratorDashboardProps) {
  const [activeTab, setActiveTab] = useState<CollabTab>('dashboard');
  const [sites, setSites] = useState<SiteRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<CollabFilter>('todos');
  const [viewMode, setViewMode] = useState<ViewMode>('cards');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Modal obrigatório para entregar TSSR Entrada (exige link do projeto)
  const [tssrDeliverySite, setTssrDeliverySite] = useState<SiteRecord | null>(
    null
  );
  const [projectLinkInput, setProjectLinkInput] = useState('');
  const [savingTssr, setSavingTssr] = useState(false);

  // Modal de confirmação ao voltar status para Pendente
  const [revertConfirm, setRevertConfirm] = useState<{
    site: SiteRecord;
    field: 'talonView' | 'tssr';
  } | null>(null);

  const loadMyDemands = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchCollaboratorSites(profile.uid);
      setSites(list);
    } catch (err) {
      setError(formatFirebaseErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [profile.uid]);

  useEffect(() => {
    void loadMyDemands();
  }, [loadMyDemands]);

  const todayYMD = getTodayLocalYMD();

  const summary = useMemo(() => {
    let talonPendente = 0;
    let talonEntregue = 0;
    let tssrPendente = 0;
    let tssrEntregue = 0;
    let atrasados = 0;

    sites.forEach((s) => {
      if (s.talonViewStatus === 'Pendente') talonPendente += 1;
      else talonEntregue += 1;
      if (s.tssrStatus === 'Pendente') tssrPendente += 1;
      else tssrEntregue += 1;
      if (isSiteOverdue(s, todayYMD)) atrasados += 1;
    });

    const uniqueSiteIds = new Set(
      sites.map((s) => normalizeKeyPart(s.siteId)).filter(Boolean)
    ).size;

    return {
      total: uniqueSiteIds,
      totalRecords: sites.length,
      talonPendente,
      talonEntregue,
      tssrPendente,
      tssrEntregue,
      atrasados,
    };
  }, [sites, todayYMD]);

  const filteredSites = useMemo(() => {
    const parsedSearch = parseMultiSiteSearch(search);
    return sites.filter((site) => {
      const overdue = isSiteOverdue(site, todayYMD);
      if (statusFilter === 'pendentes' && site.tssrStatus !== 'Pendente') {
        return false;
      }
      if (statusFilter === 'entregues' && site.tssrStatus !== 'Entregue') {
        return false;
      }
      if (
        statusFilter === 'talon_pendente' &&
        site.talonViewStatus !== 'Pendente'
      ) {
        return false;
      }
      if (
        statusFilter === 'talon_entregue' &&
        site.talonViewStatus !== 'Entregue'
      ) {
        return false;
      }
      if (statusFilter === 'atrasados' && !overdue) return false;

      return matchesMultiSiteSearch(site, parsedSearch);
    });
  }, [sites, search, statusFilter, todayYMD]);

  const priorityPreviewSites = useMemo(
    () => sites.filter((s) => s.tssrStatus === 'Pendente').slice(0, 5),
    [sites]
  );

  function replaceSiteInState(updated: SiteRecord | null) {
    if (!updated) return;
    setSites((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  }

  async function handleMarkTalonDelivered(site: SiteRecord) {
    setUpdatingId(site.id);
    setError(null);
    setSuccess(null);
    try {
      const updated = await updateTalonViewStatus(site.id, 'Entregue');
      replaceSiteInState(updated);
      setSuccess(`TalonView do site ${site.siteId} marcado como Entregue.`);
    } catch (err) {
      setError(formatFirebaseErrorMessage(err));
    } finally {
      setUpdatingId(null);
    }
  }

  function openTssrDeliveryModal(site: SiteRecord) {
    setTssrDeliverySite(site);
    setProjectLinkInput(site.linkProjeto || '');
    setError(null);
  }

  async function handleSubmitTssrDelivered(e: FormEvent) {
    e.preventDefault();
    if (!tssrDeliverySite) return;

    if (!isValidHttpUrl(projectLinkInput)) {
      setError(
        'Para marcar TSSR Entrada como Entregue, informe um link do projeto válido iniciado com http:// ou https://.'
      );
      return;
    }

    setSavingTssr(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await updateTssrStatus(
        tssrDeliverySite.id,
        'Entregue',
        projectLinkInput
      );
      replaceSiteInState(updated);
      setSuccess(
        `TSSR Entrada do site ${tssrDeliverySite.siteId} entregue com sucesso.`
      );
      setTssrDeliverySite(null);
      setProjectLinkInput('');
    } catch (err) {
      setError(formatFirebaseErrorMessage(err));
    } finally {
      setSavingTssr(false);
    }
  }

  async function handleConfirmRevertPending() {
    if (!revertConfirm) return;
    const { site, field } = revertConfirm;
    setUpdatingId(site.id);
    setError(null);
    setSuccess(null);

    try {
      const updated =
        field === 'talonView'
          ? await updateTalonViewStatus(site.id, 'Pendente')
          : await updateTssrStatus(site.id, 'Pendente');
      replaceSiteInState(updated);
      setSuccess(
        `${field === 'talonView' ? 'TalonView' : 'TSSR Entrada'} do site ${
          site.siteId
        } retornou para Pendente e a data foi limpa.`
      );
      setRevertConfirm(null);
    } catch (err) {
      setError(formatFirebaseErrorMessage(err));
    } finally {
      setUpdatingId(null);
    }
  }

  function handleViewPendingFromBanner() {
    setStatusFilter('pendentes');
    setActiveTab('minhas_demandas');
  }

  function handleSecondaryCardClick(key: DashboardSecondaryCardKey) {
    if (key === 'talon_pendente') setStatusFilter('talon_pendente');
    else if (key === 'talon_entregue') setStatusFilter('talon_entregue');
    else if (key === 'atrasado') setStatusFilter('atrasados');
    else setStatusFilter('todos');
    setActiveTab('minhas_demandas');
  }

  const navItems: NavItem[] = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      count: summary.total,
    },
    {
      id: 'minhas_demandas',
      label: 'Minhas Demandas',
      icon: ClipboardList,
      count: summary.tssrPendente,
    },
  ];

  const notifications: NotificationItem[] = useMemo(() => {
    const items: NotificationItem[] = [];
    if (summary.atrasados > 0) {
      items.push({
        id: 'collab-overdue',
        title: `${summary.atrasados} demanda(s) com Plan Entrega vencido`,
        description: 'Clique para abrir suas demandas atrasadas.',
        tone: 'danger',
        onClick: () => {
          setStatusFilter('atrasados');
          setActiveTab('minhas_demandas');
        },
      });
    }
    if (summary.tssrPendente > 0) {
      items.push({
        id: 'collab-tssr-pend',
        title: `${summary.tssrPendente} TSSR(s) pendente(s)`,
        description: 'Clique para visualizar suas entregas pendentes.',
        tone: 'warning',
        onClick: () => {
          setStatusFilter('pendentes');
          setActiveTab('minhas_demandas');
        },
      });
    }
    return items;
  }, [summary.atrasados, summary.tssrPendente]);

  return (
    <>
      <AppShell
        profile={profile}
        navItems={navItems}
        activeNavId={activeTab}
        onSelectNav={(id) => setActiveTab(id as CollabTab)}
        onSignOut={() => signOut(auth)}
        notifications={notifications}
      >
        {connectionError && (
          <FeedbackBanner type="error" message={connectionError} />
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

        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            <DashboardOverview
              totalSites={summary.total}
              totalRecords={summary.totalRecords}
              tssrEntregues={summary.tssrEntregue}
              tssrPendentes={summary.tssrPendente}
              executoresAtivos={profile.active ? 1 : 0}
              talonPendentes={summary.talonPendente}
              talonEntregues={summary.talonEntregue}
              sitesSemExecutor={0}
              planEntregaVencido={summary.atrasados}
              onViewPendingClick={handleViewPendingFromBanner}
              onSecondaryCardClick={handleSecondaryCardClick}
            />

            {/* Resumo das próximas demandas prioritárias */}
            <div className="rounded-xl border border-slate-200/80 bg-white shadow-sm overflow-hidden">
              <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Próximas Demandas Prioritárias
                  </h2>
                  <p className="text-xs text-slate-500">
                    Sites demandados para você ordenados por Prioridade Homero e
                    Plan entrega.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={loadMyDemands}
                    disabled={loading}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                    />
                    Atualizar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter('todos');
                      setActiveTab('minhas_demandas');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#009688] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#00796B] whitespace-nowrap"
                  >
                    <span>Abrir Minhas Demandas</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {loading ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Carregando suas demandas...
                </div>
              ) : priorityPreviewSites.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  {sites.length === 0
                    ? 'Nenhum site foi demandado para você até o momento.'
                    : 'Todas as suas demandas de TSSR Entrada estão entregues.'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Site Id</th>
                        <th className="px-4 py-3 font-semibold">
                          Projeto / Tipo
                        </th>
                        <th className="px-4 py-3 font-semibold">Localidade</th>
                        <th className="px-4 py-3 font-semibold">Prioridade</th>
                        <th className="px-4 py-3 font-semibold">Plan entrega</th>
                        <th className="px-4 py-3 font-semibold">TalonView</th>
                        <th className="px-4 py-3 font-semibold">TSSR Entrada</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {priorityPreviewSites.map((site) => {
                        const overdue = isSiteOverdue(site, todayYMD);
                        return (
                          <tr
                            key={site.id}
                            onClick={() => {
                              setStatusFilter('pendentes');
                              setActiveTab('minhas_demandas');
                            }}
                            className="cursor-pointer hover:bg-slate-50"
                          >
                            <td className="px-4 py-3 font-semibold text-slate-900">
                              {site.siteId}
                            </td>
                            <td className="px-4 py-3 text-slate-700">
                              {site.projeto}
                              {site.tipoDoc ? ` · ${site.tipoDoc}` : ''}
                            </td>
                            <td className="px-4 py-3 text-slate-600">
                              {site.uf} · {site.cidade}
                            </td>
                            <td className="px-4 py-3 text-slate-700">
                              {site.prioridadeHomero || '-'}
                            </td>
                            <td
                              className={`px-4 py-3 font-mono tabular-nums ${
                                overdue
                                  ? 'font-bold text-red-600'
                                  : 'text-slate-700'
                              }`}
                            >
                              {formatYMDToBR(site.planEntrega)}
                            </td>
                            <td className="px-4 py-3">
                              <StatusTag status={site.talonViewStatus} />
                            </td>
                            <td className="px-4 py-3">
                              <StatusTag
                                status={site.tssrStatus}
                                overdue={overdue}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'minhas_demandas' && (
          <div className="space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h1 className="text-xl font-bold text-slate-900">
                  Minhas Demandas
                </h1>
                <p className="mt-0.5 text-sm text-slate-600">
                  Ordenadas por Prioridade Homero e Plan entrega.
                </p>
              </div>
              <button
                type="button"
                onClick={loadMyDemands}
                disabled={loading}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 shadow-xs hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                />
                Atualizar demandas
              </button>
            </div>

            {/* Barra de busca, filtros e modo de visualização */}
            <div className="flex flex-col gap-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
                <MultiSearchInput
                  value={search}
                  onChange={setSearch}
                  placeholder="Buscar ou colar vários Site Ids..."
                  className="flex-1 min-w-[220px] max-w-md"
                />

                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
                  {(
                    [
                      ['todos', 'Todos'],
                      ['pendentes', 'TSSR Pend.'],
                      ['entregues', 'TSSR Entr.'],
                      ['talon_pendente', 'TalonView Pend.'],
                      ['talon_entregue', 'TalonView Entr.'],
                      ['atrasados', 'Atrasados'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setStatusFilter(key)}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                        statusFilter === key
                          ? 'bg-white text-[#0F172A] shadow-xs font-semibold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 self-start lg:self-auto">
                <button
                  type="button"
                  onClick={() => setViewMode('cards')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium ${
                    viewMode === 'cards'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  Cartões
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium ${
                    viewMode === 'table'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  <Table2 className="h-3.5 w-3.5" />
                  Tabela
                </button>
              </div>
            </div>

            {/* Lista de Demandas */}
            {loading ? (
              <div className="rounded-xl border border-slate-200/80 bg-white p-10 text-center text-sm text-slate-500 shadow-sm">
                Carregando suas demandas...
              </div>
            ) : filteredSites.length === 0 ? (
              <div className="rounded-xl border border-slate-200/80 bg-white p-10 text-center text-sm text-slate-500 shadow-sm">
                Nenhum site demandado encontrado com o filtro selecionado.
              </div>
            ) : viewMode === 'cards' ? (
              <div className="grid gap-4 md:grid-cols-2">
                {filteredSites.map((site) => {
                  const overdue = isSiteOverdue(site, todayYMD);
                  const busy = updatingId === site.id;

                  return (
                    <article
                      key={site.id}
                      className={`rounded-xl border bg-white p-5 shadow-sm flex flex-col justify-between gap-4 ${
                        overdue
                          ? 'border-red-300 bg-red-50/20'
                          : 'border-slate-200/80'
                      }`}
                    >
                      <div>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h2 className="text-base font-bold text-slate-900">
                              {site.siteId}
                            </h2>
                            <div className="mt-0.5 text-xs text-slate-500">
                              {site.ocSitePre || 'Sem sigla'} · Enderecoid:{' '}
                              <span className="font-mono text-slate-700">
                                {site.enderecoId || '-'}
                              </span>
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-xs font-medium text-slate-500">
                              Plan entrega
                            </div>
                            <div
                              className={`font-mono text-sm font-semibold tabular-nums ${
                                overdue ? 'text-red-700' : 'text-slate-900'
                              }`}
                            >
                              {formatYMDToBR(site.planEntrega)}
                            </div>
                          </div>
                        </div>

                        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-xs">
                          <div>
                            <dt className="text-slate-500">PROJETO</dt>
                            <dd className="font-medium text-slate-900">
                              {site.projeto}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">TIPO DE DOC</dt>
                            <dd className="font-medium text-slate-900">
                              {site.tipoDoc || '-'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">DETENTORA</dt>
                            <dd className="text-slate-800">
                              {site.detentora || '-'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Prioridade Homero</dt>
                            <dd className="font-medium text-slate-900">
                              {site.prioridadeHomero || '-'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Reg / UF / Cidade</dt>
                            <dd className="text-slate-800">
                              {site.reg || '-'} · {site.uf || '-'} ·{' '}
                              {site.cidade || '-'}
                            </dd>
                          </div>
                          <div>
                            <dt className="text-slate-500">Demandado em</dt>
                            <dd className="text-slate-800 tabular-nums">
                              {formatTimestampBR(site.demandadoEm, true)}
                            </dd>
                          </div>
                        </dl>
                      </div>

                      <div className="space-y-3 border-t border-slate-100 pt-3">
                        {site.linkVistoria && isValidHttpUrl(site.linkVistoria) && (
                          <a
                            href={site.linkVistoria}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50"
                          >
                            <ExternalLink className="h-4 w-4 text-[#009688]" />
                            Baixar vistoria
                          </a>
                        )}

                        {/* TalonView */}
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2.5">
                          <div>
                            <div className="text-xs font-semibold text-slate-700">
                              TalonView
                            </div>
                            <div className="mt-1 flex items-center gap-2">
                              <StatusTag status={site.talonViewStatus} />
                              {site.talonViewData && (
                                <span className="text-[11px] text-slate-500 tabular-nums">
                                  {formatTimestampBR(site.talonViewData, true)}
                                </span>
                              )}
                            </div>
                          </div>
                          {site.talonViewStatus === 'Pendente' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleMarkTalonDelivered(site)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Marcar Entregue
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                setRevertConfirm({ site, field: 'talonView' })
                              }
                              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
                            >
                              Voltar para Pendente
                            </button>
                          )}
                        </div>

                        {/* TSSR Entrada */}
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2.5">
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-slate-700">
                              TSSR Entrada
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-2">
                              <StatusTag
                                status={site.tssrStatus}
                                overdue={overdue}
                              />
                              {site.tssrData && (
                                <span className="text-[11px] text-slate-500 tabular-nums">
                                  {formatTimestampBR(site.tssrData, true)}
                                </span>
                              )}
                            </div>
                            {site.linkProjeto &&
                              isValidHttpUrl(site.linkProjeto) && (
                                <a
                                  href={site.linkProjeto}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-[#00796B] underline hover:text-[#004D40]"
                                >
                                  <ExternalLink className="h-3 w-3" />
                                  Abrir link do projeto enviado
                                </a>
                              )}
                          </div>
                          {site.tssrStatus === 'Pendente' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => openTssrDeliveryModal(site)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#009688] px-3 py-2 text-xs font-semibold text-white hover:bg-[#00796B] disabled:opacity-50 whitespace-nowrap"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Entregar TSSR
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                setRevertConfirm({ site, field: 'tssr' })
                              }
                              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 whitespace-nowrap"
                            >
                              Voltar para Pendente
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200/80 bg-white overflow-x-auto shadow-sm">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-3 font-semibold whitespace-nowrap">
                        Oc Site Pre
                      </th>
                      <th className="px-3 py-3 font-semibold whitespace-nowrap">
                        Enderecoid
                      </th>
                      <th className="px-3 py-3 font-semibold whitespace-nowrap">
                        Site Id
                      </th>
                      <th className="px-3 py-3 font-semibold whitespace-nowrap">
                        Reg / UF / Cidade
                      </th>
                      <th className="px-3 py-3 font-semibold whitespace-nowrap">
                        PROJETO
                      </th>
                      <th className="px-3 py-3 font-semibold whitespace-nowrap">
                        DETENTORA
                      </th>
                      <th className="px-3 py-3 font-semibold whitespace-nowrap">
                        TIPO DE DOC
                      </th>
                      <th className="px-3 py-3 font-semibold whitespace-nowrap">
                        Prioridade Homero
                      </th>
                      <th className="px-3 py-3 font-semibold whitespace-nowrap">
                        Plan entrega
                      </th>
                      <th className="px-3 py-3 font-semibold whitespace-nowrap">
                        Vistoria
                      </th>
                      <th className="px-3 py-3 font-semibold whitespace-nowrap">
                        TalonView
                      </th>
                      <th className="px-3 py-3 font-semibold whitespace-nowrap">
                        TSSR Entrada
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {filteredSites.map((site) => {
                      const overdue = isSiteOverdue(site, todayYMD);
                      const busy = updatingId === site.id;
                      return (
                        <tr
                          key={site.id}
                          className={
                            overdue
                              ? 'bg-red-50/60 hover:bg-red-50'
                              : 'hover:bg-slate-50'
                          }
                        >
                          <td className="px-3 py-3 text-slate-700">
                            {site.ocSitePre || '-'}
                          </td>
                          <td className="px-3 py-3 font-mono text-slate-700">
                            {site.enderecoId || '-'}
                          </td>
                          <td className="px-3 py-3 font-semibold text-slate-900">
                            {site.siteId}
                          </td>
                          <td className="px-3 py-3 text-slate-700">
                            {site.reg || '-'} · {site.uf || '-'} ·{' '}
                            {site.cidade || '-'}
                          </td>
                          <td className="px-3 py-3 text-slate-800">
                            {site.projeto}
                          </td>
                          <td className="px-3 py-3 text-slate-700">
                            {site.detentora || '-'}
                          </td>
                          <td className="px-3 py-3 text-slate-700">
                            {site.tipoDoc || '-'}
                          </td>
                          <td className="px-3 py-3 text-slate-800">
                            {site.prioridadeHomero || '-'}
                          </td>
                          <td className="px-3 py-3 font-mono tabular-nums">
                            <span
                              className={
                                overdue
                                  ? 'font-bold text-red-700'
                                  : 'text-slate-800'
                              }
                            >
                              {formatYMDToBR(site.planEntrega)}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            {site.linkVistoria &&
                            isValidHttpUrl(site.linkVistoria) ? (
                              <a
                                href={site.linkVistoria}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                              >
                                <ExternalLink className="h-3 w-3 text-[#009688]" />
                                Baixar vistoria
                              </a>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <div className="space-y-1">
                              <StatusTag status={site.talonViewStatus} />
                              {site.talonViewData && (
                                <div className="text-[11px] text-slate-500 tabular-nums">
                                  {formatTimestampBR(site.talonViewData, true)}
                                </div>
                              )}
                              <div>
                                {site.talonViewStatus === 'Pendente' ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleMarkTalonDelivered(site)}
                                    className="rounded bg-[#0F172A] px-2 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
                                  >
                                    Entregar
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      setRevertConfirm({
                                        site,
                                        field: 'talonView',
                                      })
                                    }
                                    className="text-[11px] text-slate-600 underline hover:text-slate-900 whitespace-nowrap"
                                  >
                                    Voltar pendente
                                  </button>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <div className="space-y-1">
                              <StatusTag
                                status={site.tssrStatus}
                                overdue={overdue}
                              />
                              {site.tssrData && (
                                <div className="text-[11px] text-slate-500 tabular-nums">
                                  {formatTimestampBR(site.tssrData, true)}
                                </div>
                              )}
                              <div>
                                {site.tssrStatus === 'Pendente' ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => openTssrDeliveryModal(site)}
                                    className="rounded bg-[#009688] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#00796B] whitespace-nowrap"
                                  >
                                    Entregar TSSR
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      setRevertConfirm({ site, field: 'tssr' })
                                    }
                                    className="text-[11px] text-slate-600 underline hover:text-slate-900 whitespace-nowrap"
                                  >
                                    Voltar pendente
                                  </button>
                                )}
                              </div>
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
      </AppShell>

      {/* Modal entrega TSSR Entrada */}
      <Modal
        open={Boolean(tssrDeliverySite)}
        onClose={() => setTssrDeliverySite(null)}
        title={`Entregar TSSR Entrada — ${tssrDeliverySite?.siteId || ''}`}
        subtitle={
          tssrDeliverySite
            ? `${tssrDeliverySite.projeto}${
                tssrDeliverySite.tipoDoc ? ` · ${tssrDeliverySite.tipoDoc}` : ''
              }`
            : undefined
        }
      >
        <form onSubmit={handleSubmitTssrDelivered} className="space-y-4">
          <p className="text-sm text-slate-600">
            Para marcar o TSSR Entrada como <strong>Entregue</strong>, informe o
            link do projeto (iniciado com <code className="text-xs">http://</code> ou{' '}
            <code className="text-xs">https://</code>). A data e hora serão gravadas
            automaticamente pelo servidor.
          </p>

          <div>
            <label
              htmlFor="project-link-input"
              className="block text-sm font-medium text-slate-700"
            >
              Link do projeto *
            </label>
            <input
              id="project-link-input"
              type="url"
              value={projectLinkInput}
              onChange={(e) => setProjectLinkInput(e.target.value)}
              placeholder="https://..."
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#009688] focus:outline-none focus:ring-2 focus:ring-[#009688]/15"
              required
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setTssrDeliverySite(null)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingTssr}
              className="rounded-lg bg-[#009688] px-4 py-2 text-sm font-semibold text-white hover:bg-[#00796B] disabled:opacity-50"
            >
              {savingTssr ? 'Salvando...' : 'Confirmar entrega'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(revertConfirm)}
        onClose={() => setRevertConfirm(null)}
        onConfirm={handleConfirmRevertPending}
        loading={Boolean(updatingId)}
        title="Voltar status para Pendente"
        message={
          revertConfirm
            ? `Deseja retornar o status de ${
                revertConfirm.field === 'talonView' ? 'TalonView' : 'TSSR Entrada'
              } do site "${revertConfirm.site.siteId}" para Pendente? A data de entrega será limpa automaticamente.`
            : ''
        }
        confirmLabel="Voltar para Pendente"
      />
    </>
  );
}
