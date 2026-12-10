import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Send } from 'lucide-react';
import {
  demandSitesByDocIds,
  fetchAvailableSitesForDemand,
} from '../services/firestoreService';
import type { SiteRecord, UserProfile } from '../types';
import {
  formatFirebaseErrorMessage,
  isValidHttpUrl,
  matchesMultiSiteSearch,
  parseMultiSiteSearch,
} from '../utils/formatters';
import { FeedbackBanner } from './Modal';
import { MultiSearchInput } from './MultiSearchInput';

interface DemandSitesViewProps {
  users: UserProfile[];
  onDemandSuccess: () => Promise<void>;
}

export function DemandSitesView({
  users,
  onDemandSuccess,
}: DemandSitesViewProps) {
  const [availableSites, setAvailableSites] = useState<SiteRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [search, setSearch] = useState('');
  const [ufFilter, setUfFilter] = useState('');
  const [projetoFilter, setProjetoFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [linksByDocId, setLinksByDocId] = useState<Record<string, string>>({});
  const [planDatesByDocId, setPlanDatesByDocId] = useState<Record<string, string>>({});
  const [bulkLink, setBulkLink] = useState('');
  const [bulkPlanDate, setBulkPlanDate] = useState('');
  const [executorId, setExecutorId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const activeExecutors = useMemo(
    () =>
      users.filter((u) => u.active && u.role === 'colaborador'),
    [users]
  );

  async function loadAvailable() {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchAvailableSitesForDemand(1500);
      setAvailableSites(list);
      setSelectedIds((prev) =>
        prev.filter((id) => list.some((site) => site.id === id))
      );
    } catch (err) {
      setError(formatFirebaseErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAvailable();
  }, []);

  const ufs = useMemo(
    () =>
      Array.from(new Set(availableSites.map((s) => s.uf).filter(Boolean))).sort(),
    [availableSites]
  );

  const projetos = useMemo(
    () =>
      Array.from(
        new Set(availableSites.map((s) => s.projeto).filter(Boolean))
      ).sort(),
    [availableSites]
  );

  const filteredSites = useMemo(() => {
    const parsedSearch = parseMultiSiteSearch(search);
    return availableSites.filter((site) => {
      if (ufFilter && site.uf !== ufFilter) return false;
      if (projetoFilter && site.projeto !== projetoFilter) return false;
      return matchesMultiSiteSearch(site, parsedSearch);
    });
  }, [availableSites, search, ufFilter, projetoFilter]);

  function toggleSelection(docId: string) {
    setSelectedIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  }

  function toggleAllFiltered() {
    const filteredIds = filteredSites.map((s) => s.id);
    const allSelected =
      filteredIds.length > 0 &&
      filteredIds.every((id) => selectedIds.includes(id));

    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !filteredIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  }

  function applyBulkLinkToSelected() {
    if (!isValidHttpUrl(bulkLink)) {
      setError('Informe um link válido iniciado com http:// ou https:// para aplicar.');
      return;
    }
    setError(null);
    const next = { ...linksByDocId };
    selectedIds.forEach((id) => {
      next[id] = bulkLink.trim();
    });
    setLinksByDocId(next);
  }

  function applyBulkPlanDateToSelected() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(bulkPlanDate)) {
      setError('Selecione uma data válida de Plan entrega para aplicar.');
      return;
    }
    setError(null);
    const next = { ...planDatesByDocId };
    selectedIds.forEach((id) => {
      next[id] = bulkPlanDate;
    });
    setPlanDatesByDocId(next);
  }

  async function handleDemandSubmit() {
    setError(null);
    setSuccess(null);

    if (selectedIds.length === 0) {
      setError('Selecione pelo menos um site disponível para demandar.');
      return;
    }

    const executor = activeExecutors.find((u) => u.uid === executorId);
    if (!executor) {
      setError('Selecione o colaborador que receberá a demanda.');
      return;
    }

    const assignments: Array<{
      docId: string;
      linkVistoria: string;
      planEntrega?: string;
    }> = [];
    for (const docId of selectedIds) {
      const link = (linksByDocId[docId] || '').trim();
      const site = availableSites.find((s) => s.id === docId);
      if (!isValidHttpUrl(link)) {
        setError(
          `Informe um link da vistoria válido (http:// ou https://) para o site ${site?.siteId || docId}.`
        );
        return;
      }

      const trimmedPlan = (planDatesByDocId[docId] || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedPlan)) {
        setError(
          `Informe a data de Plan entrega para o site ${site?.siteId || docId}.`
        );
        return;
      }

      assignments.push({
        docId,
        linkVistoria: link,
        planEntrega: trimmedPlan,
      });
    }

    setSubmitting(true);
    try {
      await demandSitesByDocIds(assignments, executor);
      setSuccess(
        `${assignments.length} site(s) demandado(s) com sucesso para ${executor.name}.`
      );
      setSelectedIds([]);
      setLinksByDocId((prev) => {
        const next = { ...prev };
        assignments.forEach((a) => delete next[a.docId]);
        return next;
      });
      setPlanDatesByDocId((prev) => {
        const next = { ...prev };
        assignments.forEach((a) => delete next[a.docId]);
        return next;
      });
      await loadAvailable();
      await onDemandSuccess();
    } catch (err) {
      setError(formatFirebaseErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  const selectedSites = useMemo(
    () =>
      selectedIds
        .map((id) => availableSites.find((s) => s.id === id))
        .filter((s): s is SiteRecord => Boolean(s)),
    [selectedIds, availableSites]
  );

  return (
    <div className="space-y-6">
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

      <div className="grid gap-6 xl:grid-cols-[1fr_400px]">
        {/* Lista de sites disponíveis */}
        <div className="rounded-xl border border-slate-200/80 bg-white overflow-hidden shadow-sm">
          <div className="border-b border-slate-200 p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Sites Disponíveis para Demanda
                </h2>
                <p className="text-xs text-slate-500 tabular-nums">
                  {filteredSites.length} disponível(is) sem executor
                </p>
              </div>
              <button
                type="button"
                onClick={loadAvailable}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                Atualizar
              </button>
            </div>

            <div className="mt-4 grid gap-2.5 sm:grid-cols-3">
              <MultiSearchInput
                value={search}
                onChange={setSearch}
                placeholder="Buscar ou colar vários Site Ids..."
              />

              <select
                value={ufFilter}
                onChange={(e) => setUfFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                <option value="">Todas as UFs</option>
                {ufs.map((uf) => (
                  <option key={uf} value={uf}>
                    {uf}
                  </option>
                ))}
              </select>

              <select
                value={projetoFilter}
                onChange={(e) => setProjetoFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                <option value="">Todos os Projetos</option>
                {projetos.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="max-h-[560px] overflow-auto">
            {loading ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Carregando sites sem executor...
              </div>
            ) : filteredSites.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Nenhum site disponível sem executor encontrado com os filtros atuais.
              </div>
            ) : (
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="sticky top-0 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        checked={
                          filteredSites.length > 0 &&
                          filteredSites.every((s) => selectedIds.includes(s.id))
                        }
                        onChange={toggleAllFiltered}
                        aria-label="Selecionar todos visíveis"
                        className="h-4 w-4 rounded border-slate-300 text-slate-900"
                      />
                    </th>
                    <th className="px-3 py-2.5 font-semibold">Site Id</th>
                    <th className="px-3 py-2.5 font-semibold">PROJETO</th>
                    <th className="px-3 py-2.5 font-semibold">TIPO DE DOC</th>
                    <th className="px-3 py-2.5 font-semibold">UF / Cidade</th>
                    <th className="px-3 py-2.5 font-semibold">Prioridade</th>
                    <th className="px-3 py-2.5 font-semibold">Plan entrega</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {filteredSites.map((site) => {
                    const checked = selectedIds.includes(site.id);
                    return (
                      <tr
                        key={site.id}
                        onClick={() => toggleSelection(site.id)}
                        className={`cursor-pointer transition-colors ${
                          checked ? 'bg-[#009688]/10' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td
                          className="px-3 py-2.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSelection(site.id)}
                            aria-label={`Selecionar ${site.siteId}`}
                            className="h-4 w-4 rounded border-slate-300 text-slate-900"
                          />
                        </td>
                        <td className="px-3 py-2.5 font-medium text-slate-900">
                          <div>{site.siteId}</div>
                          {site.ocSitePre && (
                            <div className="text-[11px] text-slate-500">
                              {site.ocSitePre}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">{site.projeto}</td>
                        <td className="px-3 py-2.5 text-slate-700">{site.tipoDoc}</td>
                        <td className="px-3 py-2.5 text-slate-600">
                          {site.uf} · {site.cidade}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">
                          {site.prioridadeHomero || '-'}
                        </td>
                        <td className="px-3 py-2.5 text-slate-400">
                          Em branco
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Painel de atribuição de demanda */}
        <div className="rounded-xl border border-slate-200/80 bg-white p-5 h-fit shadow-sm">
          <h3 className="text-base font-semibold text-slate-900">
            Atribuir Demanda ({selectedSites.length} selecionado(s))
          </h3>
            <p className="mt-1 text-xs text-slate-500">
              Cada site selecionado recebe seu link da vistoria (http/https) e a
              data de Plan entrega.
            </p>

          <div className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="executor-select"
                className="block text-xs font-semibold text-slate-700"
              >
                Colaborador (Executor)
              </label>
              <select
                id="executor-select"
                value={executorId}
                onChange={(e) => setExecutorId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              >
                <option value="">Selecione um colaborador...</option>
                {activeExecutors.map((user) => (
                  <option key={user.uid} value={user.uid}>
                    {user.name} ({user.email})
                  </option>
                ))}
              </select>
              {activeExecutors.length === 0 && (
                <p className="mt-1 text-xs text-amber-700">
                  Cadastre pelo menos um colaborador ativo na aba Usuários.
                </p>
              )}
            </div>

            {selectedSites.length > 1 && (
              <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div>
                  <label
                    htmlFor="bulk-vistoria"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Preencher mesmo link para todos (opcional)
                  </label>
                  <div className="mt-1.5 flex gap-2">
                    <input
                      id="bulk-vistoria"
                      type="url"
                      value={bulkLink}
                      onChange={(e) => setBulkLink(e.target.value)}
                      placeholder="https://..."
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={applyBulkLinkToSelected}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                    >
                      Aplicar
                    </button>
                  </div>
                </div>

                <div className="border-t border-slate-200 pt-2.5">
                  <label
                    htmlFor="bulk-plan-date"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Preencher mesmo Plan entrega para todos (opcional)
                  </label>
                  <div className="mt-1.5 flex gap-2">
                    <input
                      id="bulk-plan-date"
                      type="date"
                      value={bulkPlanDate}
                      onChange={(e) => setBulkPlanDate(e.target.value)}
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={applyBulkPlanDateToSelected}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                    >
                      Aplicar
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
              {selectedSites.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                  Marque um ou mais sites na tabela ao lado para informar o link da
                  vistoria e o Plan entrega.
                </div>
              ) : (
                selectedSites.map((site) => {
                  const currentLink = linksByDocId[site.id] || '';
                  const currentPlanDate = planDatesByDocId[site.id] || '';
                  const invalid =
                    currentLink.trim().length > 0 && !isValidHttpUrl(currentLink);
                  return (
                    <div
                      key={site.id}
                      className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-slate-900">
                          {site.siteId}
                        </span>
                        <span className="text-slate-500 truncate">
                          {site.projeto}
                          {site.tipoDoc ? ` · ${site.tipoDoc}` : ''}
                        </span>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600">
                          Link da vistoria (obrigatório)
                        </label>
                        <input
                          type="url"
                          value={currentLink}
                          onChange={(e) =>
                            setLinksByDocId((prev) => ({
                              ...prev,
                              [site.id]: e.target.value,
                            }))
                          }
                          placeholder="https://link-da-vistoria..."
                          className={`mt-1 w-full rounded-lg border bg-white px-3 py-1.5 text-xs text-slate-900 focus:outline-none ${
                            invalid
                              ? 'border-red-400 focus:border-red-600'
                              : 'border-slate-300 focus:border-slate-900'
                          }`}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600">
                          Plan entrega (obrigatório)
                        </label>
                        <input
                          type="date"
                          value={currentPlanDate}
                          onChange={(e) =>
                            setPlanDatesByDocId((prev) => ({
                              ...prev,
                              [site.id]: e.target.value,
                            }))
                          }
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <button
              type="button"
              onClick={handleDemandSubmit}
              disabled={submitting || selectedSites.length === 0 || !executorId}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#009688] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#00796B] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              {submitting
                ? 'Demandando...'
                : `Demandar ${selectedSites.length} site(s)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
