import { useState, type FormEvent } from 'react';
import { UserPlus, RefreshCw } from 'lucide-react';
import { createSystemUser, updateSystemUser } from '../services/firestoreService';
import type { UserProfile, UserRole } from '../types';
import { formatFirebaseErrorMessage } from '../utils/formatters';
import { ConfirmModal, FeedbackBanner, Modal } from './Modal';

interface UsersManagementViewProps {
  currentUserId: string;
  users: UserProfile[];
  onUsersChanged: () => Promise<void>;
}

export function UsersManagementView({
  currentUserId,
  users,
  onUsersChanged,
}: UsersManagementViewProps) {
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [initialPassword, setInitialPassword] = useState('');
  const [role, setRole] = useState<UserRole>('colaborador');
  const [creating, setCreating] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [confirmToggleUser, setConfirmToggleUser] = useState<UserProfile | null>(null);
  const [updatingUser, setUpdatingUser] = useState(false);

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (name.trim().length < 2) {
      setError('Informe o nome completo do usuário.');
      return;
    }
    if (!email.trim().includes('@')) {
      setError('Informe um e-mail válido.');
      return;
    }
    if (initialPassword.length < 6) {
      setError('A senha inicial deve ter pelo menos 6 caracteres.');
      return;
    }

    setCreating(true);
    try {
      const created = await createSystemUser({
        name,
        email,
        initialPassword,
        role,
      });
      setSuccess(
        `Usuário "${created.name}" (${created.email}) criado como ${
          created.role === 'coordenador' ? 'Coordenador' : 'Colaborador'
        }. No primeiro acesso será exigida a troca de senha.`
      );
      setName('');
      setEmail('');
      setInitialPassword('');
      setRole('colaborador');
      setShowCreateModal(false);
      await onUsersChanged();
    } catch (err) {
      setError(formatFirebaseErrorMessage(err));
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleActive() {
    if (!confirmToggleUser) return;
    setUpdatingUser(true);
    setError(null);
    try {
      await updateSystemUser(confirmToggleUser.uid, {
        active: !confirmToggleUser.active,
      });
      setSuccess(
        `Usuário "${confirmToggleUser.name}" ${
          confirmToggleUser.active ? 'desativado' : 'reativado'
        } com sucesso.`
      );
      setConfirmToggleUser(null);
      await onUsersChanged();
    } catch (err) {
      setError(formatFirebaseErrorMessage(err));
    } finally {
      setUpdatingUser(false);
    }
  }

  async function handleRefresh() {
    setRefreshing(true);
    setError(null);
    try {
      await onUsersChanged();
    } catch (err) {
      setError(formatFirebaseErrorMessage(err));
    } finally {
      setRefreshing(false);
    }
  }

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

      <div className="rounded-xl border border-slate-200/80 bg-white overflow-hidden shadow-sm">
        <div className="flex flex-col gap-4 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Usuários Cadastrados
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Somente coordenadores criam contas. O usuário troca a senha inicial no
              primeiro acesso.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setShowCreateModal(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-[#009688] px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-[#00796B] whitespace-nowrap shrink-0"
            >
              <UserPlus className="h-4 w-4" />
              Novo usuário
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Nome</th>
                <th className="px-4 py-3 font-semibold">E-mail</th>
                <th className="px-4 py-3 font-semibold">Perfil</th>
                <th className="px-4 py-3 font-semibold">Primeiro acesso</th>
                <th className="px-4 py-3 font-semibold">Situação</th>
                <th className="px-4 py-3 font-semibold text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {users.map((user) => {
                const isSelf = user.uid === currentUserId;
                return (
                  <tr key={user.uid} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {user.name}
                      {isSelf && (
                        <span className="ml-2 text-xs text-slate-500">(Você)</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{user.email}</td>
                    <td className="px-4 py-3 text-slate-700">
                      {user.role === 'coordenador' ? 'Coordenador' : 'Colaborador'}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {user.mustChangePassword ? (
                        <span className="text-amber-700 font-medium">
                          Aguardando troca de senha
                        </span>
                      ) : (
                        <span className="text-slate-500">Senha alterada</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded-md border px-2 py-0.5 text-xs font-semibold ${
                          user.active
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-red-200 bg-red-50 text-red-700'
                        }`}
                      >
                        {user.active ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {!isSelf && (
                        <button
                          type="button"
                          onClick={() => setConfirmToggleUser(user)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                        >
                          {user.active ? 'Desativar' : 'Ativar'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {users.length === 0 && (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-sm text-slate-500"
                  >
                    Nenhum usuário encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Cadastrar novo usuário"
        subtitle="Você continuará conectado após criar a conta."
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          <div>
            <label
              htmlFor="new-user-name"
              className="block text-sm font-medium text-slate-700"
            >
              Nome completo
            </label>
            <input
              id="new-user-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Maria Silva"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              required
            />
          </div>

          <div>
            <label
              htmlFor="new-user-email"
              className="block text-sm font-medium text-slate-700"
            >
              E-mail de acesso
            </label>
            <input
              id="new-user-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="maria.silva@empresa.com.br"
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              required
            />
          </div>

          <div>
            <label
              htmlFor="new-user-pass"
              className="block text-sm font-medium text-slate-700"
            >
              Senha inicial (mínimo 6 caracteres)
            </label>
            <input
              id="new-user-pass"
              type="text"
              value={initialPassword}
              onChange={(e) => setInitialPassword(e.target.value)}
              placeholder="Ex.: Tssr@2026"
              minLength={6}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
              required
            />
          </div>

          <div>
            <label
              htmlFor="new-user-role"
              className="block text-sm font-medium text-slate-700"
            >
              Perfil de acesso
            </label>
            <select
              id="new-user-role"
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            >
              <option value="colaborador">Colaborador (vê apenas suas demandas)</option>
              <option value="coordenador">Coordenador (acesso completo)</option>
            </select>
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowCreateModal(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-lg bg-[#009688] px-4 py-2 text-sm font-semibold text-white hover:bg-[#00796B] disabled:opacity-50"
            >
              {creating ? 'Criando...' : 'Criar usuário'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(confirmToggleUser)}
        onClose={() => setConfirmToggleUser(null)}
        onConfirm={handleToggleActive}
        loading={updatingUser}
        danger={Boolean(confirmToggleUser?.active)}
        title={
          confirmToggleUser?.active ? 'Desativar usuário' : 'Reativar usuário'
        }
        message={
          confirmToggleUser?.active
            ? `Deseja desativar "${confirmToggleUser.name}"? O usuário perderá acesso ao sistema imediatamente.`
            : `Deseja reativar "${confirmToggleUser?.name}"?`
        }
        confirmLabel={confirmToggleUser?.active ? 'Desativar' : 'Ativar'}
      />
    </div>
  );
}
