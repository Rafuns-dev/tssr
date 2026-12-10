import { useState, type FormEvent } from 'react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { HelpCircle, Lock, Mail } from 'lucide-react';
import { auth } from '../firebase';
import { formatFirebaseErrorMessage } from '../utils/formatters';
import { FeedbackBanner, Modal } from './Modal';

interface LoginViewProps {
  connectionError: string | null;
  profileError: { uid: string; email: string; message: string } | null;
  onRetryProfile: () => Promise<void>;
  onSignOutProfileError: () => Promise<void>;
}

export function LoginView({
  connectionError,
  profileError,
  onRetryProfile,
  onSignOutProfileError,
}: LoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSetupGuide, setShowSetupGuide] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError('Informe seu e-mail e sua senha.');
      return;
    }

    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
    } catch (err) {
      setError(formatFirebaseErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F1F5F9] flex flex-col justify-center px-4 py-10">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-7 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[#0F172A] text-white shadow-sm">
            <svg
              viewBox="0 0 24 24"
              className="h-6 w-6 text-[#009688]"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 3L4 20h3.5l1.7-3.8h5.6L16.5 20H20L12 3z" />
              <path d="M10.3 13l1.7-3.9 1.7 3.9h-3.4z" />
            </svg>
          </div>
          <div className="text-xs font-bold uppercase tracking-widest text-[#009688]">
            AMETA
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[#0F172A]">
            Demanda TSSR Entrada
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Acesso restrito a coordenadores e colaboradores cadastrados.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-sm sm:p-8">
          {connectionError && (
            <div className="mb-5">
              <FeedbackBanner type="error" message={connectionError} />
            </div>
          )}

          {profileError ? (
            <div className="space-y-4">
              <FeedbackBanner type="error" message={profileError.message} />
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 space-y-1.5">
                <div>
                  <span className="font-medium text-slate-900">E-mail autenticado:</span>{' '}
                  {profileError.email}
                </div>
                <div className="break-all font-mono">
                  <span className="font-sans font-medium text-slate-900">UID:</span>{' '}
                  {profileError.uid}
                </div>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={onRetryProfile}
                  className="flex-1 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800"
                >
                  Tentar novamente
                </button>
                <button
                  type="button"
                  onClick={() => setShowSetupGuide(true)}
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  Ver passo a passo
                </button>
                <button
                  type="button"
                  onClick={onSignOutProfileError}
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  Sair
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {error && (
                <FeedbackBanner
                  type="error"
                  message={error}
                  onDismiss={() => setError(null)}
                />
              )}

              <div>
                <label
                  htmlFor="login-email"
                  className="block text-sm font-medium text-slate-700"
                >
                  E-mail
                </label>
                <div className="relative mt-1.5">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="seu.nome@empresa.com.br"
                    className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                    required
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-sm font-medium text-slate-700"
                >
                  Senha
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="login-password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Digite sua senha"
                    className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-[#009688] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#00796B] disabled:opacity-50"
              >
                {loading ? 'Entrando...' : 'Entrar no sistema'}
              </button>
            </form>
          )}
        </div>

        <div className="mt-5 text-center">
          <button
            type="button"
            onClick={() => setShowSetupGuide(true)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 transition-colors hover:text-slate-900"
          >
            <HelpCircle className="h-3.5 w-3.5" />
            Primeiro acesso? Como criar o primeiro Coordenador no Firebase
          </button>
        </div>
      </div>

      <Modal
        open={showSetupGuide}
        onClose={() => setShowSetupGuide(false)}
        title="Criar o primeiro Coordenador no Firebase Console"
        subtitle='Projeto conectado: "tssr-entrada"'
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4 text-sm text-slate-700 leading-relaxed">
          <p>
            Como não existe auto-cadastro no sistema, o primeiro usuário
            Coordenador precisa ser criado uma única vez pelo Console do
            Firebase. Depois disso, ele mesmo cadastra todos os demais
            coordenadores e colaboradores diretamente pela tela do sistema.
          </p>

          <ol className="list-decimal space-y-3 pl-5">
            <li>
              <strong className="text-slate-900">Ative o login por E-mail/Senha:</strong>{' '}
              no Console do Firebase do projeto <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">tssr-entrada</code>, acesse{' '}
              <strong>Authentication → Sign-in method</strong> e ative o provedor{' '}
              <strong>E-mail/senha</strong>.
            </li>
            <li>
              <strong className="text-slate-900">Crie o usuário no Authentication:</strong>{' '}
              vá em <strong>Authentication → Users → Add user</strong>, informe o
              e-mail e a senha inicial do coordenador e copie o{' '}
              <strong>UID do usuário</strong> gerado na lista.
            </li>
            <li>
              <strong className="text-slate-900">Crie o perfil no Firestore:</strong>{' '}
              acesse <strong>Firestore Database → Dados → Iniciar coleção</strong>{' '}
              com o nome <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">users</code>.
              Use exatamente o <strong>UID copiado</strong> como{' '}
              <strong>ID do documento</strong> e adicione os campos abaixo:
              <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800">
                name (string): &quot;Nome do Coordenador&quot;
                <br />
                email (string): &quot;email@empresa.com&quot;
                <br />
                role (string): &quot;coordenador&quot;
                <br />
                active (boolean): true
                <br />
                mustChangePassword (boolean): false
                <br />
                createdAt (timestamp): data/hora atual
                <br />
                updatedAt (timestamp): data/hora atual
              </div>
            </li>
            <li>
              <strong className="text-slate-900">Publique as regras e índices:</strong>{' '}
              em <strong>Firestore Database → Regras</strong>, cole o conteúdo de{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">firestore.rules</code>{' '}
              e clique em <strong>Publicar</strong>. Em{' '}
              <strong>Firestore Database → Índices</strong>, crie os índices de{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">firestore.indexes.json</code>.
            </li>
          </ol>
        </div>
      </Modal>
    </div>
  );
}
