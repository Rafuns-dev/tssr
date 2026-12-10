import type { Timestamp } from 'firebase/firestore';
import type { SiteRecord } from '../types';

export function normalizeText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).replace(/\s+/g, ' ').trim();
}

export function normalizeHeader(header: unknown): string {
  return normalizeText(header)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeKeyPart(value: string): string {
  return normalizeText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

export function buildDedupKey(siteId: string, projeto: string, tipoDoc: string): string {
  return `${normalizeKeyPart(siteId)}||${normalizeKeyPart(projeto)}||${normalizeKeyPart(tipoDoc)}`;
}

export function isValidHttpUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 2000) return false;
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function getTodayLocalYMD(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatYMDToBR(ymd: string | null | undefined): string {
  if (!ymd) return '-';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) return ymd;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function formatTimestampBR(ts: Timestamp | null | undefined, withTime = true): string {
  if (!ts) return '-';
  try {
    const date = ts.toDate();
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
    }).format(date);
  } catch {
    return '-';
  }
}

export function isSiteOverdue(
  site: Pick<SiteRecord, 'planEntrega' | 'tssrStatus' | 'executorId'>,
  todayYMD = getTodayLocalYMD()
): boolean {
  if (!site.executorId) return false;
  if (site.tssrStatus !== 'Pendente') return false;
  if (!site.planEntrega) return false;
  return site.planEntrega < todayYMD;
}

export function extractPriorityWeight(priority: string): number {
  const cleaned = normalizeText(priority);
  if (!cleaned) return Number.MAX_SAFE_INTEGER;
  const numMatch = /\d+/.exec(cleaned);
  if (numMatch) return Number(numMatch[0]);
  const lower = cleaned.toLowerCase();
  if (lower.includes('crit') || lower.includes('emerg')) return 0;
  if (lower.includes('alta')) return 1;
  if (lower.includes('media') || lower.includes('média')) return 2;
  if (lower.includes('baixa')) return 3;
  return Number.MAX_SAFE_INTEGER - 1;
}

export function comparePriorityAndPlan(a: SiteRecord, b: SiteRecord): number {
  const weightA = extractPriorityWeight(a.prioridadeHomero);
  const weightB = extractPriorityWeight(b.prioridadeHomero);
  if (weightA !== weightB) return weightA - weightB;

  const textCmp = (a.prioridadeHomero || 'zzz').localeCompare(
    b.prioridadeHomero || 'zzz',
    'pt-BR',
    { numeric: true, sensitivity: 'base' }
  );
  if (textCmp !== 0) return textCmp;

  const planA = a.planEntrega || '9999-12-31';
  const planB = b.planEntrega || '9999-12-31';
  if (planA !== planB) return planA.localeCompare(planB);

  return (a.siteId || '').localeCompare(b.siteId || '', 'pt-BR', { numeric: true });
}

export function formatFirebaseErrorMessage(error: unknown): string {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'E-mail ou senha incorretos. Verifique os dados informados.';
  }
  if (code === 'auth/invalid-email') {
    return 'Formato de e-mail inválido.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'Este e-mail já está cadastrado no Firebase Authentication.';
  }
  if (code === 'auth/weak-password') {
    return 'A senha precisa ter pelo menos 6 caracteres.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'O provedor E-mail/Senha não está ativado no Firebase Authentication do projeto "tssr-entrada".';
  }
  if (code === 'auth/requires-recent-login') {
    return 'Por segurança, confirme sua senha atual para concluir a alteração.';
  }
  if (code === 'permission-denied' || rawMessage.includes('Missing or insufficient permissions')) {
    return 'Permissão negada pelo Firestore. Verifique se as regras (firestore.rules) foram publicadas no projeto "tssr-entrada" e se seu usuário possui perfil ativo.';
  }
  if (code === 'failed-precondition' || rawMessage.includes('requires an index')) {
    const urlMatch = /https:\/\/console\.firebase\.google\.com\/[^\s"']+/.exec(rawMessage);
    if (urlMatch) {
      return `Índice composto necessário no Firestore. Crie o índice clicando no link gerado pelo Firebase ou publicando o firestore.indexes.json: ${urlMatch[0]}`;
    }
    return 'Índice composto necessário no Firestore. Publique o arquivo firestore.indexes.json no projeto "tssr-entrada".';
  }
  if (code === 'unavailable' || rawMessage.includes('the client is offline')) {
    return 'Sem conexão com o Firestore. Verifique sua internet ou se o banco de dados Firestore já foi criado no projeto "tssr-entrada".';
  }

  return rawMessage || 'Ocorreu um erro inesperado ao comunicar com o Firebase.';
}

export interface ParsedSiteSearch {
  tokens: string[];
  tokenSet: Set<string>;
  isMulti: boolean;
  rawLower: string;
}

export function parseMultiSiteSearch(input: string): ParsedSiteSearch {
  const rawLower = input.trim().toLowerCase();
  if (!rawLower) {
    return {
      tokens: [],
      tokenSet: new Set(),
      isMulti: false,
      rawLower: '',
    };
  }

  const rawTokens = rawLower
    .split(/[\s,;\t\r\n]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const uniqueTokens = Array.from(new Set(rawTokens));
  return {
    tokens: uniqueTokens,
    tokenSet: new Set(uniqueTokens),
    isMulti: uniqueTokens.length > 1,
    rawLower,
  };
}

export function matchesMultiSiteSearch(
  site: Pick<
    SiteRecord,
    'siteId' | 'enderecoId' | 'ocSitePre' | 'cidade' | 'projeto' | 'tipoDoc' | 'executorName' | 'uf'
  >,
  parsed: ParsedSiteSearch,
  options?: { includeExecutorName?: boolean; includeUf?: boolean }
): boolean {
  if (!parsed.rawLower) return true;

  const siteId = site.siteId.toLowerCase();
  const enderecoId = site.enderecoId.toLowerCase();
  const ocSitePre = site.ocSitePre.toLowerCase();
  const cidade = site.cidade.toLowerCase();
  const projeto = site.projeto.toLowerCase();
  const tipoDoc = site.tipoDoc.toLowerCase();
  const executorName = (site.executorName || '').toLowerCase();
  const uf = site.uf.toLowerCase();

  if (!parsed.isMulti) {
    const q = parsed.rawLower;
    return (
      siteId.includes(q) ||
      enderecoId.includes(q) ||
      ocSitePre.includes(q) ||
      cidade.includes(q) ||
      projeto.includes(q) ||
      tipoDoc.includes(q) ||
      (options?.includeExecutorName ? executorName.includes(q) : false) ||
      (options?.includeUf ? uf.includes(q) : false)
    );
  }

  // Correspondência exata O(1) para colagem de listas sem limite (Site Id, Enderecoid ou Oc Site Pre)
  if (
    (siteId && parsed.tokenSet.has(siteId)) ||
    (enderecoId && parsed.tokenSet.has(enderecoId)) ||
    (ocSitePre && parsed.tokenSet.has(ocSitePre))
  ) {
    return true;
  }

  // Preserva busca por frase (ex.: cidade ou projeto com várias palavras)
  if (
    cidade.includes(parsed.rawLower) ||
    projeto.includes(parsed.rawLower) ||
    (options?.includeExecutorName && executorName.includes(parsed.rawLower))
  ) {
    return true;
  }

  // Correspondência parcial quando há múltiplos trechos colados
  if (parsed.tokens.length <= 500) {
    return parsed.tokens.some(
      (tok) =>
        tok.length >= 3 &&
        (siteId.includes(tok) ||
          enderecoId.includes(tok) ||
          ocSitePre.includes(tok))
    );
  }

  return false;
}
