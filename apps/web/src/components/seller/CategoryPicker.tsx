'use client';

import { Check, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api/client';
import type { CategoryNode } from '@/lib/api/types';
import { useT } from '@/lib/i18n/client';
import { pick } from '@/lib/urls';
import { iconFor } from '../home/CategoryIcon';
import { Dialog } from '../ui/Dialog';

interface Flat { node: CategoryNode; trail: CategoryNode[] }

function flatten(tree: CategoryNode[]): Flat[] {
  const out: Flat[] = [];
  const walk = (nodes: CategoryNode[], up: CategoryNode[]) => nodes.forEach((n) => { out.push({ node: n, trail: [...up, n] }); walk(n.children ?? [], [...up, n]); });
  walk(tree, []);
  return out;
}

/**
 * Choosing where a product is listed, made for phones: the chosen path as one button ("Shoes › Men's shoes › Sneakers"),
 * and a sheet to go down one level at a time or search by name (English or Arabic). A department with types under it
 * asks for the type, so shoppers find the product under Men › Sneakers, but the department itself can still be used.
 */
export function CategoryPicker({ id, value, onChange }: { id: string; value: string; onChange: (id: string) => void }) {
  const t = useT();
  const [tree, setTree] = useState<CategoryNode[] | null>(null);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<CategoryNode[]>([]); // the levels opened in the sheet
  const [q, setQ] = useState('');
  useEffect(() => { api<CategoryNode[]>('/categories', { auth: 'none' }).then(setTree).catch(() => setTree([])); }, []);
  const flat = useMemo(() => flatten(tree ?? []), [tree]);
  const chosen = flat.find((f) => f.node.id === value);
  const name = (n: CategoryNode) => pick(t.locale, n.name, n.nameAr);
  const path = (trail: CategoryNode[]) => trail.map(name).join(' › ');

  const here = at.at(-1);
  const list = here ? here.children : tree ?? [];
  const found = q.trim().length >= 2
    ? flat.filter((f) => `${f.node.name} ${f.node.nameAr} ${f.node.shortName ?? ''} ${f.node.shortNameAr ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 30)
    : null;

  const choose = (n: CategoryNode) => { onChange(n.id); setOpen(false); };
  const start = () => { setQ(''); setAt(chosen ? chosen.trail.slice(0, -1).filter((x) => x.children.length) : []); setOpen(true); };

  return (
    <>
      <button id={id} type="button" onClick={start} className="input flex min-h-11 items-center justify-between gap-2 text-start" aria-haspopup="dialog" data-testid="category-picker">
        <span className={`min-w-0 flex-1 truncate ${chosen ? 'text-ink-900' : 'text-ink-400'}`}>{chosen ? path(chosen.trail) : t('seller.form.choose')}</span>
        <ChevronRight className="size-4 shrink-0 text-ink-400 rtl:rotate-180" aria-hidden />
      </button>
      {chosen && chosen.node.children.length > 0 && (
        <p className="mt-1 text-xs text-sand-700" data-testid="category-picker-deeper">{t('seller.form.categoryDeeper')}</p>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title={t('seller.form.category')} closeLabel={t('common.close')} sheet>
        <div className="space-y-3">
          <label className="relative block">
            <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-400" aria-hidden />
            <input className="input ps-9" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('seller.form.categorySearch')} aria-label={t('seller.form.categorySearch')} data-testid="category-picker-search" />
          </label>

          {found ? (
            <ul className="divide-y divide-ink-100 rounded-xl border border-ink-200">
              {found.length ? found.map((f) => (
                <li key={f.node.id}>
                  <button type="button" onClick={() => choose(f.node)} className="flex w-full items-center gap-3 px-3 py-3 text-start hover:bg-ink-50">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-ink-900">{name(f.node)}</span>
                      {f.trail.length > 1 && <span className="block truncate text-xs text-ink-500">{path(f.trail.slice(0, -1))}</span>}
                    </span>
                    {f.node.id === value && <Check className="size-4 text-brand-600" aria-hidden />}
                  </button>
                </li>
              )) : <li className="px-3 py-6 text-center text-sm text-ink-500">{t('seller.form.categoryNone')}</li>}
            </ul>
          ) : (
            <>
              {here && (
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setAt(at.slice(0, -1))} className="inline-flex h-9 items-center gap-1 rounded-full bg-ink-100 ps-2 pe-3 text-[13px] font-semibold text-ink-800">
                    <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden />{at.length > 1 ? name(at.at(-2)!) : t('category.all')}
                  </button>
                  <span className="min-w-0 truncate text-sm font-bold text-ink-900">{name(here)}</span>
                </div>
              )}
              <ul className="divide-y divide-ink-100 rounded-xl border border-ink-200" data-testid="category-picker-list">
                {here && (
                  <li>
                    <button type="button" onClick={() => choose(here)} className="flex w-full items-center gap-3 px-3 py-3 text-start text-sm text-ink-600 hover:bg-ink-50">
                      <span className="flex-1">{t('seller.form.categoryUseAll', { name: name(here) })}</span>
                      {here.id === value && <Check className="size-4 text-brand-600" aria-hidden />}
                    </button>
                  </li>
                )}
                {list.map((n) => {
                  const I = iconFor(n.slug);
                  const deeper = n.children.length > 0;
                  return (
                    <li key={n.id}>
                      <button type="button" onClick={() => (deeper ? setAt([...at, n]) : choose(n))} className="flex w-full items-center gap-3 px-3 py-3 text-start hover:bg-ink-50">
                        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700"><I className="size-[18px]" strokeWidth={1.7} aria-hidden /></span>
                        <span className="min-w-0 flex-1 truncate font-semibold text-ink-900">{here ? pick(t.locale, n.shortName ?? n.name, n.shortNameAr ?? n.nameAr) : name(n)}</span>
                        {n.id === value && <Check className="size-4 text-brand-600" aria-hidden />}
                        {deeper && <ChevronRight className="size-4 shrink-0 text-ink-400 rtl:rotate-180" aria-hidden />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </Dialog>
    </>
  );
}
