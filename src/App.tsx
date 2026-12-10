import { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { CollaboratorDashboard } from './components/CollaboratorDashboard';
import { CoordinatorDashboard } from './components/CoordinatorDashboard';
import { FirstAccessPasswordView } from './components/FirstAccessPasswordView';
import { LoginView } from './components/LoginView';
import { auth, testFirestoreConnection } from './firebase';
import { fetchUserProfile } from './services/firestoreService';
import type { UserProfile } from './types';
import { formatFirebaseErrorMessage } from './utils/formatters';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<{
    uid: string;
    email: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    void testFirestoreConnection().then((res) => {
      if (!res.ok && res.errorMessage) {
        setConnectionError(res.errorMessage);
      }
    });
  }, []);

  async function loadProfileForUser(user: User) {
    setLoadingProfile(true);
    setProfileError(null);
    try {
      const { profile: userProfile, invalidActiveDetail } = await fetchUserProfile(
        user.uid
      );
      setConnectionError(null);
      if (!userProfile) {
        setProfile(null);
        setProfileError({
          uid: user.uid,
          email: user.email || '',
          message:
            'Sua conta existe no Authentication, mas ainda não possui documento de perfil na coleção "users" do Firestore.',
        });
        return;
      }

      if (!userProfile.active) {
        setProfile(null);
        setProfileError({
          uid: user.uid,
          email: user.email || '',
          message:
            invalidActiveDetail ||
            'Seu usuário está desativado no sistema. Solicite a reativação ao coordenador.',
        });
        return;
      }

      setProfile(userProfile);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'permission-denied') {
        setConnectionError(null);
      }
      setProfile(null);
      setProfileError({
        uid: user.uid,
        email: user.email || '',
        message: formatFirebaseErrorMessage(err),
      });
    } finally {
      setLoadingProfile(false);
    }
  }

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);

      if (!user) {
        setProfile(null);
        setProfileError(null);
        setLoadingProfile(false);
        return;
      }

      void loadProfileForUser(user);
    });

    return unsubscribe;
  }, []);

  if (!authReady || loadingProfile) {
    return (
      <div className="min-h-screen bg-[#F1F5F9] flex items-center justify-center p-6">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-slate-300 border-t-[#009688]" />
          <p className="mt-3 text-sm font-medium text-slate-600">
            Conectando ao projeto Firebase &quot;tssr-entrada&quot;...
          </p>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return (
      <LoginView
        connectionError={connectionError}
        profileError={profileError}
        onRetryProfile={async () => {
          if (firebaseUser) {
            await loadProfileForUser(firebaseUser);
          }
        }}
        onSignOutProfileError={async () => {
          await signOut(auth);
          setProfileError(null);
        }}
      />
    );
  }

  if (profile.mustChangePassword) {
    return (
      <FirstAccessPasswordView
        profile={profile}
        onPasswordUpdated={() => {
          setProfile((prev) =>
            prev ? { ...prev, mustChangePassword: false } : prev
          );
        }}
      />
    );
  }

  if (profile.role === 'coordenador') {
    return (
      <CoordinatorDashboard
        profile={profile}
        connectionError={connectionError}
      />
    );
  }

  return (
    <CollaboratorDashboard
      profile={profile}
      connectionError={connectionError}
    />
  );
}
