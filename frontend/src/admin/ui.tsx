import { useEffect, useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import type { PageMeta } from '@/shared';
import { Modal } from '@/components/ui/Modal';

export function useAdminTheme() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const raw = localStorage.getItem('udx-admin-theme');
      return raw === 'light' || raw === 'dark' ? raw : 'dark';
    } catch { return 'dark'; }
  });
  useEffect(() => {
    try { localStorage.setItem('udx-admin-theme', theme); } catch { /* storage may be off */ }
  }, [theme]);
  return [theme, setTheme] as const;
}

export const AdminHeader = ({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) => (
  <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
    <div>
      <h1 className="!text-[1.75rem] sm:!text-[2rem] font-bold tracking-tight">{title}</h1>
      {subtitle && <p className="mt-1 text-sm" style={{ color: 'var(--a-muted)' }}>{subtitle}</p>}
    </div>
    {children}
  </div>
);

export const Panel = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <div className={`a-card overflow-hidden ${className}`}>{children}</div>
);

const tones = {
  blue: 'bg-[#8B5CF6]/18 text-[#c4b5fd] border border-[#8B5CF6]/30',
  purple: 'bg-[#B84BE0]/18 text-[#e879f9] border border-[#B84BE0]/30',
  green: 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25',
  amber: 'bg-amber-500/15 text-amber-300 border border-amber-500/25',
  red: 'bg-red-500/15 text-red-300 border border-red-500/25',
  grey: 'bg-white/[0.06] text-[#A5A0AE] border border-[var(--a-border-strong)]',
};
export type Tone = keyof typeof tones;
export const Badge = ({ tone = 'grey', children }: { tone?: Tone; children: ReactNode }) => (
  <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${tones[tone]}`}>
    {children}
  </span>
);

export function SearchBox({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const [text, setText] = useState(value);
  useEffect(() => {
    if (text === value) return;
    const timer = setTimeout(() => onChange(text), 300);
    return () => clearTimeout(timer);
  }, [text, value, onChange]);
  return (
    <div className="relative min-w-52 flex-1 sm:max-w-xs">
      <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2" style={{ color: 'var(--a-muted)' }} aria-hidden />
      <input type="search" aria-label={label} placeholder={label} value={text} onChange={(e) => setText(e.target.value)} className="a-input !min-h-10 !pl-9 text-sm" />
    </div>
  );
}

export interface Filter { key: string; label: string; options: { value: string; label: string }[] }
export const FilterSelect = ({ filter, value, onChange }: { filter: Filter; value: string; onChange: (v: string) => void }) => (
  <select aria-label={filter.label} value={value} onChange={(e) => onChange(e.target.value)} className="a-input !min-h-10 !w-auto text-sm">
    <option value="">{filter.label}: all</option>
    {filter.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
  </select>
);

export interface Column<T> { label: string; render: (row: T) => ReactNode; className?: string }
export function DataTable<T extends { id: string }>({ rows, columns, onOpen, actions }: {
  rows: T[]; columns: Column<T>[]; onOpen?: (row: T) => void; actions?: (row: T) => ReactNode;
}) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b text-xs uppercase tracking-wider" style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)', background: 'var(--a-card-2)' }}>
            {columns.map((c) => <th key={c.label} className="px-5 py-3.5 font-semibold whitespace-nowrap">{c.label}</th>)}
            {actions && <th className="px-5 py-3.5 text-right"><span className="sr-only">Actions</span></th>}
          </tr>
        </thead>
        <tbody className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
          {rows.map((row) => (
            <tr key={row.id} className="transition-colors hover:bg-white/[0.03]">
              {columns.map((c, i) => (
                <td key={c.label} className={`px-5 py-3.5 align-middle ${c.className ?? ''}`}>
                  {i === 0 && onOpen ? (
                    <button type="button" className="text-left font-semibold hover:text-[#B84BE0]" style={{ color: 'var(--a-text)' }} onClick={() => onOpen(row)}>
                      {c.render(row)}
                    </button>
                  ) : c.render(row)}
                </td>
              ))}
              {actions && <td className="px-5 py-2 text-right whitespace-nowrap">{actions(row)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pager({ meta, onPage }: { meta: PageMeta; onPage: (page: number) => void }) {
  if (meta.totalPages <= 1) {
    return <p className="border-t px-5 py-3 text-xs" style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}>{meta.total} {meta.total === 1 ? 'item' : 'items'}</p>;
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-3 text-xs" style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}>
      <span>Page {meta.page} of {meta.totalPages} · {meta.total} items</span>
      <span className="flex gap-2">
        <button type="button" className="a-btn-ghost px-3 py-1.5 text-xs" disabled={meta.page <= 1} onClick={() => onPage(meta.page - 1)}>Previous</button>
        <button type="button" className="a-btn-ghost px-3 py-1.5 text-xs" disabled={meta.page >= meta.totalPages} onClick={() => onPage(meta.page + 1)}>Next</button>
      </span>
    </div>
  );
}

export function ConfirmDialog({ open, title, text, confirmLabel, busy, onConfirm, onClose }: {
  open: boolean; title: string; text: string; confirmLabel: string; busy?: boolean; onConfirm: () => void; onClose: () => void;
}) {
  return (
    <Modal open={open} title={title} description={text} onClose={onClose}>
      <div className="flex justify-end gap-3">
        <button type="button" className="a-btn-ghost px-4 py-2 text-sm" onClick={onClose}>Cancel</button>
        <button type="button" className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50" disabled={busy} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
