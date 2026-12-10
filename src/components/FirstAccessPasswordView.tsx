import { useState, type FormEvent } from 'react';
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  signOut,
  updatePassword,
} from 'firebase/auth';
import { KeyRound } from 'lucide-react';
import { auth } from '../firebase';
import { completeFirstAccessPasswordChange } from '../services/firestoreService';
import type { UserProfile } from '../types';
import { formatFirebaseErrorMessage } from '../utils/formatters';
import { FeedbackBanner } from './Modal';

interface FirstAccessPasswordViewProps {
  profile: UserProfile;
  onPasswordUpdated: () => void;
}

export function FirstAccessPasswordView({
  profile,
  onPasswordUpdated,
}: FirstAccessPasswordViewProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 6) {
      setError('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('A nova senha deve ser diferente da senha inicial.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('A confirmação da nova senha não confere.');
      return;
    }

    const user = auth.currentUser;
    if (!user || !user.email) {
      setError('Sessão expirada. Faça login novamente.');
      return;
    }

    setLoading(true);
    try {
      const credential = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, credential);
      await updatePassword(user, newPassword);
      await completeFirstAccessPasswordChange(profile.uid);
      onPasswordUpdated();
    } catch (err) {
      setError(formatFirebaseErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F1F5F9] flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-md rounded-xl border border-slate-200/80 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6 flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700 border border-amber-200">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              Troca obrigatória de senha
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Olá, <strong>{profile.name}</strong>. Por segurança, defina uma nova
              senha pessoal antes de acessar o sistema.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <FeedbackBanner
              type="error"
              message={error}
              onDismiss={() => setError(null)}
            />
          )}

          <div>
            <label
              htmlFor="current-pass"
              className="block text-sm font-medium text-slate-700"
            >
              Senha inicial (atual)
            </label>
            <input
              id="current-pass"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              required
            />
          </div>

          <div>
            <label
              htmlFor="new-pass"
              className="block text-sm font-medium text-slate-700"
            >
              Nova senha (mínimo 6 caracteres)
            </label>
            <input
              id="new-pass"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              minLength={6}
              required
            />
          </div>

          <div>
            <label
              htmlFor="confirm-pass"
              className="block text-sm font-medium text-slate-700"
            >
              Confirmar nova senha
            </label>
            <input
              id="confirm-pass"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
              minLength={6}
              required
            />
          </div>

          <div className="pt-2 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              Sair
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex-1 rounded-lg bg-[#009688] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#00796B] disabled:opacity-50"
            >
              {loading ? 'Salvando...' : 'Atualizar senha e entrar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
