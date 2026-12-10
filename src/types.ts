import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'coordenador' | 'colaborador';

export type DeliveryStatus = 'Pendente' | 'Entregue';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  mustChangePassword: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface SiteRecord {
  id: string;
  // Colunas vindas do Excel (somente estas)
  ocSitePre: string;
  enderecoId: string;
  siteId: string;
  reg: string;
  uf: string;
  cidade: string;
  projeto: string;
  detentora: string;
  tipoDoc: string;
  prioridadeHomero: string;
  planEntrega: string; // Formato YYYY-MM-DD ou ''

  // Controle interno de deduplicação
  dedupKey: string;

  // Colunas controladas pelo sistema
  executorId: string | null;
  executorName: string | null;
  executorEmail: string | null;
  demandadoEm: Timestamp | null;
  linkVistoria: string | null;
  talonViewStatus: DeliveryStatus;
  talonViewData: Timestamp | null;
  tssrStatus: DeliveryStatus;
  tssrData: Timestamp | null;
  linkProjeto: string | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export type ImportRowStatus =
  | 'new'
  | 'duplicate_db'
  | 'duplicate_sheet'
  | 'error';

export interface ParsedSiteInput {
  ocSitePre: string;
  enderecoId: string;
  siteId: string;
  reg: string;
  uf: string;
  cidade: string;
  projeto: string;
  detentora: string;
  tipoDoc: string;
  prioridadeHomero: string;
  planEntrega: string;
  dedupKey: string;
}

export interface ImportPreviewRow {
  rowNumber: number;
  status: ImportRowStatus;
  errorReason?: string;
  data: ParsedSiteInput;
}

export interface ImportPreviewSummary {
  totalRows: number;
  newCount: number;
  duplicateDbCount: number;
  duplicateSheetCount: number;
  errorCount: number;
  rows: ImportPreviewRow[];
}

export type StatusFilterOption =
  | 'todos'
  | 'sem_demanda'
  | 'demandado'
  | 'talon_pendente'
  | 'talon_entregue'
  | 'tssr_pendente'
  | 'tssr_entregue'
  | 'atrasado';

export interface SiteFilters {
  search: string;
  executorId: string;
  uf: string;
  cidade: string;
  projeto: string;
  detentora: string;
  prioridade: string;
  status: StatusFilterOption;
}

export interface DashboardCounts {
  total: number;
  totalRecords?: number;
  semDemanda: number;
  talonPendente: number;
  talonEntregue: number;
  tssrPendente: number;
  tssrEntregue: number;
  atrasados: number;
}
