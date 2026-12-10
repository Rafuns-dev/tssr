import type { DeliveryStatus } from '../types';

interface StatusTagProps {
  status: DeliveryStatus;
  overdue?: boolean;
}

export function StatusTag({ status, overdue = false }: StatusTagProps) {
  if (overdue && status === 'Pendente') {
    return (
      <span className="inline-flex items-center rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700 whitespace-nowrap">
        Pendente · Atrasado
      </span>
    );
  }

  if (status === 'Entregue') {
    return (
      <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 whitespace-nowrap">
        Entregue
      </span>
    );
  }

  return (
    <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 whitespace-nowrap">
      Pendente
    </span>
  );
}
