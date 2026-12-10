import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
  type DocumentData,
} from 'firebase/firestore';
import {
  createAuthUserWithoutSignOut,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import type {
  DashboardCounts,
  DeliveryStatus,
  ParsedSiteInput,
  SiteRecord,
  UserProfile,
  UserRole,
} from '../types';
import {
  comparePriorityAndPlan,
  getTodayLocalYMD,
  isSiteOverdue,
  normalizeKeyPart,
} from '../utils/formatters';

function mapUserDoc(snap: QueryDocumentSnapshot<DocumentData>): UserProfile {
  const data = snap.data();
  return {
    uid: snap.id,
    name: String(data.name || ''),
    email: String(data.email || ''),
    role: data.role === 'coordenador' ? 'coordenador' : 'colaborador',
    active: Boolean(data.active),
    mustChangePassword: Boolean(data.mustChangePassword),
    createdAt: data.createdAt ?? null,
    updatedAt: data.updatedAt ?? null,
  };
}

function mapSiteDoc(snap: QueryDocumentSnapshot<DocumentData>): SiteRecord {
  const d = snap.data();
  return {
    id: snap.id,
    ocSitePre: String(d.ocSitePre || ''),
    enderecoId: String(d.enderecoId || ''),
    siteId: String(d.siteId || ''),
    reg: String(d.reg || ''),
    uf: String(d.uf || ''),
    cidade: String(d.cidade || ''),
    projeto: String(d.projeto || ''),
    detentora: String(d.detentora || ''),
    tipoDoc: String(d.tipoDoc || ''),
    prioridadeHomero: String(d.prioridadeHomero || ''),
    planEntrega: String(d.planEntrega || ''),
    dedupKey: String(d.dedupKey || ''),
    executorId: d.executorId ?? null,
    executorName: d.executorName ?? null,
    executorEmail: d.executorEmail ?? null,
    demandadoEm: d.demandadoEm ?? null,
    linkVistoria: d.linkVistoria ?? null,
    talonViewStatus: d.talonViewStatus === 'Entregue' ? 'Entregue' : 'Pendente',
    talonViewData: d.talonViewData ?? null,
    tssrStatus: d.tssrStatus === 'Entregue' ? 'Entregue' : 'Pendente',
    tssrData: d.tssrData ?? null,
    linkProjeto: d.linkProjeto ?? null,
    createdAt: d.createdAt ?? null,
    updatedAt: d.updatedAt ?? null,
  };
}

export interface UserProfileResult {
  profile: UserProfile | null;
  invalidActiveDetail?: string;
}

export async function fetchUserProfile(uid: string): Promise<UserProfileResult> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return { profile: null };
    const data = snap.data();

    let invalidActiveDetail: string | undefined;
    if (data.active !== true) {
      if (data.active === undefined) {
        invalidActiveDetail =
          'O campo "active" está ausente no seu documento do Firestore. Adicione o campo active (tipo boolean) com valor true.';
      } else if (data.active !== false) {
        invalidActiveDetail = `O campo "active" no seu documento do Firestore está com tipo inválido (${typeof data.active}: "${String(data.active)}"). Altere para o tipo boolean com valor true.`;
      }
    }

    return {
      profile: {
        uid: snap.id,
        name: String(data.name || ''),
        email: String(data.email || ''),
        role: data.role === 'coordenador' ? 'coordenador' : 'colaborador',
        active: data.active === true,
        mustChangePassword: Boolean(data.mustChangePassword),
        createdAt: data.createdAt ?? null,
        updatedAt: data.updatedAt ?? null,
      },
      invalidActiveDetail,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function completeFirstAccessPasswordChange(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      mustChangePassword: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchAllUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), orderBy('name', 'asc'), limit(200));
    const snap = await getDocs(q);
    return snap.docs.map(mapUserDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createSystemUser(input: {
  name: string;
  email: string;
  initialPassword: string;
  role: UserRole;
}): Promise<UserProfile> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const trimmedName = input.name.trim();

  // Cria no Firebase Auth via instância secundária para não deslogar o coordenador
  const newUid = await createAuthUserWithoutSignOut(
    normalizedEmail,
    input.initialPassword
  );

  const path = `users/${newUid}`;
  try {
    await setDoc(doc(db, 'users', newUid), {
      name: trimmedName,
      email: normalizedEmail,
      role: input.role,
      active: true,
      mustChangePassword: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      uid: newUid,
      name: trimmedName,
      email: normalizedEmail,
      role: input.role,
      active: true,
      mustChangePassword: true,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSystemUser(
  uid: string,
  updates: {
    name?: string;
    role?: UserRole;
    active?: boolean;
    mustChangePassword?: boolean;
  }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchDashboardCounts(
  loadedSitesForFallback?: SiteRecord[],
  allSitesLoadedLocally = false
): Promise<{ counts: DashboardCounts; indexWarning?: string }> {
  const sitesCol = collection(db, 'sites');
  const todayStr = getTodayLocalYMD();

  const countUniqueSiteIds = (list: SiteRecord[]): number =>
    new Set(
      list.map((s) => normalizeKeyPart(s.siteId)).filter(Boolean)
    ).size;

  const computeFromLoaded = (list: SiteRecord[]): DashboardCounts => ({
    total: countUniqueSiteIds(list),
    totalRecords: list.length,
    semDemanda: list.filter((s) => s.executorId === null).length,
    talonPendente: list.filter((s) => s.talonViewStatus === 'Pendente').length,
    talonEntregue: list.filter((s) => s.talonViewStatus === 'Entregue').length,
    tssrPendente: list.filter((s) => s.tssrStatus === 'Pendente').length,
    tssrEntregue: list.filter((s) => s.tssrStatus === 'Entregue').length,
    atrasados: list.filter((s) => isSiteOverdue(s, todayStr)).length,
  });

  try {
    const [
      totalSnap,
      semDemandaSnap,
      talonPendSnap,
      talonEntSnap,
      tssrPendSnap,
      tssrEntSnap,
    ] = await Promise.all([
      getCountFromServer(sitesCol),
      getCountFromServer(query(sitesCol, where('executorId', '==', null))),
      getCountFromServer(query(sitesCol, where('talonViewStatus', '==', 'Pendente'))),
      getCountFromServer(query(sitesCol, where('talonViewStatus', '==', 'Entregue'))),
      getCountFromServer(query(sitesCol, where('tssrStatus', '==', 'Pendente'))),
      getCountFromServer(query(sitesCol, where('tssrStatus', '==', 'Entregue'))),
    ]);

    const totalRecords = totalSnap.data().count;
    let uniqueSitesTotal = totalRecords;
    let atrasadosFromDocs: number | null = null;

    if (allSitesLoadedLocally && loadedSitesForFallback) {
      uniqueSitesTotal = countUniqueSiteIds(loadedSitesForFallback);
      atrasadosFromDocs = loadedSitesForFallback.filter((s) =>
        isSiteOverdue(s, todayStr)
      ).length;
    } else if (totalRecords <= 5000) {
      try {
        const allDocsSnap = await getDocs(query(sitesCol, limit(5000)));
        uniqueSitesTotal = new Set(
          allDocsSnap.docs
            .map((d) => normalizeKeyPart(String(d.data().siteId || '')))
            .filter(Boolean)
        ).size;
        atrasadosFromDocs = allDocsSnap.docs.reduce((acc, docSnap) => {
          const data = docSnap.data();
          const hasExecutor = Boolean(data.executorId);
          const isPending = data.tssrStatus === 'Pendente';
          const plan = String(data.planEntrega || '');
          return acc + (hasExecutor && isPending && plan && plan < todayStr ? 1 : 0);
        }, 0);
      } catch {
        if (loadedSitesForFallback) {
          uniqueSitesTotal = countUniqueSiteIds(loadedSitesForFallback);
        }
      }
    } else if (loadedSitesForFallback) {
      uniqueSitesTotal = countUniqueSiteIds(loadedSitesForFallback);
    }

    let atrasados = atrasadosFromDocs ?? 0;
    let indexWarning: string | undefined;

    if (atrasadosFromDocs === null) {
      try {
        const pendSnap = await getDocs(
          query(sitesCol, where('tssrStatus', '==', 'Pendente'), limit(3000))
        );
        atrasados = pendSnap.docs.reduce((acc, docSnap) => {
          const data = docSnap.data();
          const hasExecutor = Boolean(data.executorId);
          const plan = String(data.planEntrega || '');
          return acc + (hasExecutor && plan && plan < todayStr ? 1 : 0);
        }, 0);
      } catch {
        if (loadedSitesForFallback) {
          atrasados = loadedSitesForFallback.filter((s) =>
            isSiteOverdue(s, todayStr)
          ).length;
        }
      }
    }

    return {
      counts: {
        total: uniqueSitesTotal,
        totalRecords,
        semDemanda: semDemandaSnap.data().count,
        talonPendente: talonPendSnap.data().count,
        talonEntregue: talonEntSnap.data().count,
        tssrPendente: tssrPendSnap.data().count,
        tssrEntregue: tssrEntSnap.data().count,
        atrasados,
      },
      indexWarning,
    };
  } catch (error) {
    if (loadedSitesForFallback) {
      return { counts: computeFromLoaded(loadedSitesForFallback) };
    }
    handleFirestoreError(error, OperationType.LIST, 'sites');
  }
}

export async function fetchCoordinatorSitesPage(options?: {
  pageSize?: number;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
}): Promise<{
  sites: SiteRecord[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}> {
  const pageSize = options?.pageSize ?? 250;
  const path = 'sites';
  try {
    const constraints = [orderBy('createdAt', 'desc'), limit(pageSize + 1)];
    const q = options?.cursor
      ? query(
          collection(db, path),
          orderBy('createdAt', 'desc'),
          startAfter(options.cursor),
          limit(pageSize + 1)
        )
      : query(collection(db, path), ...constraints);

    const snap = await getDocs(q);
    const hasMore = snap.docs.length > pageSize;
    const docs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;

    return {
      sites: docs.map(mapSiteDoc),
      lastDoc: docs.length > 0 ? docs[docs.length - 1] : null,
      hasMore,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAvailableSitesForDemand(pageSize = 1500): Promise<SiteRecord[]> {
  const path = 'sites';
  try {
    const q = query(
      collection(db, path),
      where('executorId', '==', null),
      limit(pageSize)
    );
    const snap = await getDocs(q);
    return snap.docs.map(mapSiteDoc).sort(comparePriorityAndPlan);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchCollaboratorSites(uid: string): Promise<SiteRecord[]> {
  const path = 'sites';
  try {
    const q = query(
      collection(db, path),
      where('executorId', '==', uid),
      limit(500)
    );
    const snap = await getDocs(q);
    return snap.docs.map(mapSiteDoc).sort(comparePriorityAndPlan);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllDemandedSites(maxResults = 2500): Promise<SiteRecord[]> {
  const path = 'sites';
  try {
    const q = query(
      collection(db, path),
      where('executorId', '!=', null),
      limit(maxResults)
    );
    const snap = await getDocs(q);
    return snap.docs.map(mapSiteDoc).sort(comparePriorityAndPlan);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Consulta somente as chaves de deduplicação necessárias em lotes de 30 (limite do operador "in"),
 * evitando baixar a coleção inteira do Firestore durante importações.
 */
export async function checkExistingDedupKeys(
  dedupKeys: string[]
): Promise<Set<string>> {
  const existing = new Set<string>();
  if (dedupKeys.length === 0) return existing;

  const chunkSize = 30;
  const path = 'sites';

  try {
    for (let i = 0; i < dedupKeys.length; i += chunkSize) {
      const chunk = dedupKeys.slice(i, i + chunkSize);
      const q = query(collection(db, path), where('dedupKey', 'in', chunk));
      const snap = await getDocs(q);
      snap.docs.forEach((d) => {
        const key = d.data().dedupKey;
        if (typeof key === 'string') existing.add(key);
      });
    }
    return existing;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function importNewSitesInBatches(
  newRows: ParsedSiteInput[]
): Promise<number> {
  if (newRows.length === 0) return 0;

  const batchLimit = 400; // Abaixo do limite de 500 operações por WriteBatch
  let createdCount = 0;
  const path = 'sites';

  try {
    for (let i = 0; i < newRows.length; i += batchLimit) {
      const slice = newRows.slice(i, i + batchLimit);
      const batch = writeBatch(db);

      for (const item of slice) {
        const newRef = doc(collection(db, path));
        batch.set(newRef, {
          ocSitePre: item.ocSitePre,
          enderecoId: item.enderecoId,
          siteId: item.siteId,
          reg: item.reg,
          uf: item.uf,
          cidade: item.cidade,
          projeto: item.projeto,
          detentora: item.detentora,
          tipoDoc: item.tipoDoc,
          prioridadeHomero: item.prioridadeHomero,
          planEntrega: '',
          dedupKey: item.dedupKey,
          executorId: null,
          executorName: null,
          executorEmail: null,
          demandadoEm: null,
          linkVistoria: null,
          talonViewStatus: 'Pendente',
          talonViewData: null,
          tssrStatus: 'Pendente',
          tssrData: null,
          linkProjeto: null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      createdCount += slice.length;
    }
    return createdCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function demandSitesByDocIds(
  assignments: Array<{
    docId: string;
    linkVistoria: string;
    planEntrega?: string;
  }>,
  executor: UserProfile
): Promise<void> {
  if (assignments.length === 0) return;

  const batchLimit = 400;
  const path = 'sites';

  try {
    for (let i = 0; i < assignments.length; i += batchLimit) {
      const slice = assignments.slice(i, i + batchLimit);
      const batch = writeBatch(db);

      for (const item of slice) {
        const ref = doc(db, path, item.docId);
        const updatePayload: Record<string, unknown> = {
          executorId: executor.uid,
          executorName: executor.name,
          executorEmail: executor.email,
          linkVistoria: item.linkVistoria.trim(),
          demandadoEm: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (item.planEntrega !== undefined) {
          updatePayload.planEntrega = item.planEntrega.trim();
        }
        batch.update(ref, updatePayload);
      }

      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateSiteDemand(
  docId: string,
  payload: {
    executor: UserProfile;
    linkVistoria: string;
    planEntrega?: string;
    executorChanged: boolean;
  }
): Promise<void> {
  const path = `sites/${docId}`;
  try {
    const updatePayload: Record<string, unknown> = {
      executorId: payload.executor.uid,
      executorName: payload.executor.name,
      executorEmail: payload.executor.email,
      linkVistoria: payload.linkVistoria.trim(),
      updatedAt: serverTimestamp(),
    };
    if (payload.planEntrega !== undefined) {
      updatePayload.planEntrega = payload.planEntrega.trim();
    }
    if (payload.executorChanged) {
      updatePayload.demandadoEm = serverTimestamp();
    }
    await updateDoc(doc(db, 'sites', docId), updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function cancelSiteDemand(docId: string): Promise<void> {
  const path = `sites/${docId}`;
  try {
    await updateDoc(doc(db, 'sites', docId), {
      executorId: null,
      executorName: null,
      executorEmail: null,
      demandadoEm: null,
      linkVistoria: null,
      planEntrega: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateTalonViewStatus(
  docId: string,
  status: DeliveryStatus
): Promise<SiteRecord | null> {
  const path = `sites/${docId}`;
  try {
    await updateDoc(doc(db, 'sites', docId), {
      talonViewStatus: status,
      talonViewData: status === 'Entregue' ? serverTimestamp() : null,
      updatedAt: serverTimestamp(),
    });
    const refreshed = await getDoc(doc(db, 'sites', docId));
    return refreshed.exists() ? mapSiteDoc(refreshed as QueryDocumentSnapshot<DocumentData>) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateTssrStatus(
  docId: string,
  status: DeliveryStatus,
  linkProjeto?: string | null
): Promise<SiteRecord | null> {
  const path = `sites/${docId}`;
  try {
    const payload: Record<string, unknown> = {
      tssrStatus: status,
      tssrData: status === 'Entregue' ? serverTimestamp() : null,
      updatedAt: serverTimestamp(),
    };
    if (linkProjeto !== undefined) {
      payload.linkProjeto = linkProjeto ? linkProjeto.trim() : null;
    }
    await updateDoc(doc(db, 'sites', docId), payload);
    const refreshed = await getDoc(doc(db, 'sites', docId));
    return refreshed.exists() ? mapSiteDoc(refreshed as QueryDocumentSnapshot<DocumentData>) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
