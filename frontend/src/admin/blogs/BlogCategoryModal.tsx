import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { BlogCategory } from '@/shared';
import { get, messageOf, send } from '@/api/client';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/context/ToastContext';

export function BlogCategoryManagerModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const client = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState<BlogCategory | null>(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');

  const query = useQuery({
    queryKey: ['admin', 'blog-categories'],
    queryFn: () => get<BlogCategory[]>('/admin/blogs/categories'),
    enabled: open,
  });

  const resetForm = () => { setEditing(null); setName(''); setSlug(''); setDescription(''); };

  const save = useMutation({
    mutationFn: () =>
      editing
        ? send<BlogCategory>('put', `/admin/blogs/categories/${editing.id}`, { name, slug, description, order: editing.order ?? 0 })
        : send<BlogCategory>('post', '/admin/blogs/categories', { name, slug, description, order: 0 }),
    onSuccess: (r) => {
      toast(r.message);
      client.invalidateQueries({ queryKey: ['admin', 'blog-categories'] });
      client.invalidateQueries({ queryKey: ['blogs'] });
      resetForm();
    },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  const remove = useMutation({
    mutationFn: (id: string) => send('delete', `/admin/blogs/categories/${id}`),
    onSuccess: (r) => {
      toast(r.message);
      client.invalidateQueries({ queryKey: ['admin', 'blog-categories'] });
      client.invalidateQueries({ queryKey: ['admin', 'blogs'] });
      client.invalidateQueries({ queryKey: ['blogs'] });
    },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  return (
    <Modal open={open} onClose={onClose} title="Blog Categories" wide>
      <div className="space-y-5">
        <form
          className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2"
          style={{ background: 'var(--a-card-2)', borderColor: 'var(--a-border)' }}
          onSubmit={(e) => { e.preventDefault(); save.mutate(); }}
        >
          <div>
            <label className="mb-1 block text-xs font-medium">Category Name</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Exam Strategy" className="a-input text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Slug (optional)</label>
            <input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="exam-strategy" className="a-input text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium">Description (optional)</label>
            <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Short summary shown when filtering by category" className="a-input text-sm" />
          </div>
          <div className="flex justify-end gap-2 sm:col-span-2">
            {editing && <button type="button" onClick={resetForm} className="a-btn-ghost px-3 py-1.5 text-xs">Cancel edit</button>}
            <button type="submit" disabled={save.isPending || !name.trim()} className="a-btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold">
              <Plus className="size-3.5" aria-hidden />{editing ? 'Update Category' : 'Add Category'}
            </button>
          </div>
        </form>

        <div className="max-h-72 divide-y overflow-y-auto rounded-xl border" style={{ borderColor: 'var(--a-border)' }}>
          {(query.data ?? []).length === 0 ? (
            <p className="p-4 text-sm" style={{ color: 'var(--a-muted)' }}>No categories yet. Create one above to organize blog articles.</p>
          ) : (query.data ?? []).map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="font-semibold">{c.name} <span className="ml-1.5 text-xs font-normal" style={{ color: 'var(--a-muted)' }}>/{c.slug}</span></p>
                {c.description && <p className="truncate text-xs" style={{ color: 'var(--a-muted)' }}>{c.description}</p>}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs tabular-nums" style={{ color: 'var(--a-muted)' }}>{c.postCount ?? 0} posts</span>
                <button
                  type="button"
                  title="Edit category"
                  onClick={() => { setEditing(c); setName(c.name); setSlug(c.slug); setDescription(c.description ?? ''); }}
                  className="grid size-8 place-items-center rounded-lg hover:bg-white/10"
                >
                  <Pencil className="size-3.5" />
                </button>
                <button
                  type="button"
                  title="Delete category"
                  onClick={() => remove.mutate(c.id)}
                  disabled={remove.isPending}
                  className="grid size-8 place-items-center rounded-lg text-red-400 hover:bg-white/10"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
