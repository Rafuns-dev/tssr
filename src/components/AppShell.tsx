import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { UserProfile } from '../types';

export interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  count?: number;
}

export interface NotificationItem {
  id: string;
  title: string;
  description: string;
  tone: 'danger' | 'warning' | 'info';
  onClick?: () => void;
}

interface AppShellProps {
  profile: UserProfile;
  navItems: NavItem[];
  activeNavId: string;
  onSelectNav: (id: string) => void;
  onSignOut: () => void;
  notifications?: NotificationItem[];
  children: ReactNode;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function AmetaLogo({ collapsed }: { collapsed: boolean }) {
  return (
    <div className="flex items-center gap-3 min-w-0">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white p-1 shadow-sm overflow-hidden">
        <img
          src="/public/assets/aistudio/images_feb6fbd0.png"
          alt="Ameta Serviços"
          className="h-full w-full object-contain"
        />
      </div>
      {!collapsed && (
        <div className="min-w-0">
          <div className="text-sm font-bold tracking-wide text-white leading-tight">
            AMETA SERVIÇOS
          </div>
          <div className="text-[11px] font-medium text-slate-400 truncate">
            Demanda TSSR Entrada
          </div>
        </div>
      )}
    </div>
  );
}

export function AppShell({
  profile,
  navItems,
  activeNavId,
  onSelectNav,
  onSignOut,
  notifications = [],
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!notifOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [notifOpen]);

  const roleLabel =
    profile.role === 'coordenador' ? 'Coordenador' : 'Colaborador';
  const initials = getInitials(profile.name);

  return (
    <div className="min-h-screen bg-[#F1F5F9] text-slate-900">
      {/* Menu Lateral Fixo e Recolhível (Desktop) */}
      <aside
        className={`hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:flex-col bg-[#0F172A] text-white transition-all duration-200 ${
          collapsed ? 'lg:w-20' : 'lg:w-64'
        }`}
      >
        <div
          className={`flex h-16 items-center border-b border-slate-800/80 px-4 ${
            collapsed ? 'justify-center' : 'justify-between'
          }`}
        >
          <AmetaLogo collapsed={collapsed} />
          {!collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              title="Recolher menu"
              aria-label="Recolher menu"
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}
        </div>

        {collapsed && (
          <div className="flex justify-center pt-3">
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              title="Expandir menu"
              aria-label="Expandir menu"
              className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeNavId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectNav(item.id)}
                title={collapsed ? item.label : undefined}
                className={`group flex w-full items-center rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                  collapsed ? 'justify-center' : 'justify-between gap-2'
                } ${
                  active
                    ? 'bg-[#009688] text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="h-[18px] w-[18px] shrink-0" />
                  {!collapsed && (
                    <span className="truncate">{item.label}</span>
                  )}
                </span>
                {!collapsed && item.count !== undefined && (
                  <span
                    className={`rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Usuário logado no rodapé do menu */}
        <div className="border-t border-slate-800/80 p-3">
          <div
            className={`flex items-center gap-3 rounded-xl bg-slate-800/50 p-2.5 ${
              collapsed ? 'justify-center' : ''
            }`}
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#009688] text-xs font-bold text-white">
              {initials}
            </div>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold text-white">
                  {profile.name}
                </div>
                <div className="truncate text-[11px] text-slate-400">
                  {profile.email}
                </div>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Drawer Mobile */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="flex h-full w-72 flex-col bg-[#0F172A] text-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex h-16 items-center justify-between border-b border-slate-800 px-4">
              <AmetaLogo collapsed={false} />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                aria-label="Fechar menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-4">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeNavId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-[#009688] text-white shadow-sm'
                        : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="h-[18px] w-[18px] shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.count !== undefined && (
                      <span
                        className={`rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="border-t border-slate-800 p-3">
              <div className="flex items-center gap-3 rounded-xl bg-slate-800/60 p-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#009688] text-xs font-bold text-white">
                  {initials}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-white">
                    {profile.name}
                  </div>
                  <div className="truncate text-[11px] text-slate-400">
                    {profile.email}
                  </div>
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Área Principal */}
      <div
        className={`flex min-h-screen flex-col transition-all duration-200 ${
          collapsed ? 'lg:pl-20' : 'lg:pl-64'
        }`}
      >
        {/* Barra Superior Branca */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 shadow-xs sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
              aria-label="Abrir menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <span className="inline-flex items-center gap-1.5 rounded-md border border-[#009688]/30 bg-[#009688]/10 px-2.5 py-1 text-xs font-semibold text-[#00796B] whitespace-nowrap">
              {roleLabel}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Notificações */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label="Notificações"
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                <Bell className="h-4 w-4" />
                {notifications.length > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white tabular-nums">
                    {notifications.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-200 bg-white p-3 shadow-lg z-40">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="text-xs font-semibold text-slate-900">
                      Notificações ({notifications.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-slate-400 hover:text-slate-700"
                      aria-label="Fechar notificações"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {notifications.length === 0 ? (
                    <p className="py-5 text-center text-xs text-slate-500">
                      Nenhuma pendência crítica no momento.
                    </p>
                  ) : (
                    <div className="mt-2 space-y-2 max-h-72 overflow-y-auto">
                      {notifications.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            n.onClick?.();
                          }}
                          className={`w-full rounded-lg border p-2.5 text-left transition-colors ${
                            n.tone === 'danger'
                              ? 'border-red-200 bg-red-50/70 hover:bg-red-50'
                              : n.tone === 'warning'
                              ? 'border-amber-200 bg-amber-50/70 hover:bg-amber-50'
                              : 'border-slate-200 bg-slate-50/70 hover:bg-slate-100'
                          }`}
                        >
                          <div className="text-xs font-semibold text-slate-900">
                            {n.title}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-600">
                            {n.description}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Avatar + Nome + E-mail */}
            <div className="flex items-center gap-2.5 border-l border-slate-200 pl-2 sm:pl-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0F172A] text-xs font-bold text-white">
                {initials}
              </div>
              <div className="hidden md:block text-left leading-tight max-w-[180px]">
                <div className="truncate text-xs font-semibold text-slate-900">
                  {profile.name}
                </div>
                <div className="truncate text-[11px] text-slate-500">
                  {profile.email}
                </div>
              </div>
            </div>

            {/* Botão Sair */}
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-red-600 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sair</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 space-y-6">{children}</main>
      </div>
    </div>
  );
}
