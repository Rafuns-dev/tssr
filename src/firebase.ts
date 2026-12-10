import { initializeApp, getApps, deleteApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  createUserWithEmailAndPassword,
  signOut,
  type Auth,
} from 'firebase/auth';
import {
  initializeFirestore,
  doc,
  getDocFromServer,
  type Firestore,
} from 'firebase/firestore';

// Configuração centralizada do projeto Firebase existente: "tssr-entrada"
export const firebaseConfig = {
  apiKey: 'AIzaSyB4rWpBHSsEgWkDX4_Oi_nRqrCqweEAGW0',
  authDomain: 'tssr-entrada.firebaseapp.com',
  projectId: 'tssr-entrada',
  storageBucket: 'tssr-entrada.firebasestorage.app',
  messagingSenderId: '31013130428',
  appId: '1:31013130428:web:106a8455bd227b691600b9',
};

export const app: FirebaseApp = initializeApp(firebaseConfig);
export const auth: Auth = getAuth(app);
export const db: Firestore = initializeFirestore(app, {
  experimentalAutoDetectLongPolling: true,
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw error instanceof Error ? error : new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<{
  ok: boolean;
  errorMessage?: string;
}> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { ok: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : '';

    // permission-denied significa que o Firestore respondeu normalmente e as regras estão ativas
    if (
      code === 'permission-denied' ||
      msg.toLowerCase().includes('missing or insufficient permissions')
    ) {
      return { ok: true };
    }

    if (
      msg.toLowerCase().includes('the client is offline') ||
      code === 'unavailable' ||
      msg.toLowerCase().includes('failed to get document because the client is offline')
    ) {
      return {
        ok: false,
        errorMessage:
          'Não foi possível conectar ao Firestore do projeto "tssr-entrada". Verifique sua conexão com a internet e se o banco Firestore foi criado no Console do Firebase.',
      };
    }

    return { ok: true };
  }
}

/**
 * Cria uma conta no Firebase Authentication usando uma instância secundária do App,
 * garantindo que o coordenador autenticado na instância principal NÃO seja deslogado.
 */
export async function createAuthUserWithoutSignOut(
  email: string,
  initialPassword: string
): Promise<string> {
  const secondaryAppName = `secondary-user-creator-${Date.now()}`;
  const existing = getApps().find((a) => a.name === secondaryAppName);
  const secondaryApp = existing ?? initializeApp(firebaseConfig, secondaryAppName);
  const secondaryAuth = getAuth(secondaryApp);

  try {
    const credential = await createUserWithEmailAndPassword(
      secondaryAuth,
      email.trim().toLowerCase(),
      initialPassword
    );
    const newUid = credential.user.uid;
    await signOut(secondaryAuth);
    return newUid;
  } finally {
    await deleteApp(secondaryApp).catch(() => undefined);
  }
}
