'use client';

import { CheckCircle2, ExternalLink, Search, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/errors';
import { useT } from '@/lib/i18n/client';
import { paths } from '@/lib/urls';
import { Spinner } from '../ui/Spinner';
import { ScanButton } from './Scan';

export interface BarcodeMatch {
  title: string; titleAr: string | null; shortDescription: string | null; shortDescriptionAr: string | null; description: string | null; descriptionAr: string | null;
  brandId: string | null; brandName: string | null; categoryId: string; categoryName: string; warrantyMonths: number | null;
}
interface Outside { source: string; title: string; titleAr: string | null; brandName: string | null; brandId: string | null }
interface Result { code: string; mine: { productId: string; title: string } | null; match: BarcodeMatch | null; outside?: Outside | null }

/**
 * Barcode first, like Amazon's "find it in the catalogue": scan or type it, see whether you sell it already, and start
 * from the details FastMoveX already knows (never another shop's photos or price).
 */
export function BarcodeLookup({ code, onCode, onUse }: { code: string; onCode: (c: string) => void; onUse: (m: BarcodeMatch) => void }) {
  const t = useT();
  const l = t.locale;
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [used, setUsed] = useState(false);

  async function look(c = code) {
    if (c.trim().length < 6) return;
    setBusy(true); setError(''); setUsed(false);
    try { setRes(await api<Result>(`/seller/catalog/barcode/${encodeURIComponent(c.trim())}`)); } catch (e) { setError(errorMessage(e, t)); setRes(null); } finally { setBusy(false); }
  }

  return (
    <div className="col-span-full space-y-2">
      <div className="flex flex-wrap gap-2">
        <ScanButton onCode={(c) => { onCode(c); void look(c); }} />
        <button type="button" className="btn-secondary" disabled={busy || code.trim().length < 6} onClick={() => void look()} data-testid="barcode-lookup">{busy ? <Spinner /> : <Search className="size-4" aria-hidden />}{t('sc.barcode.lookup')}</button>
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      {res && res.code === code.trim() && (
        <div className="space-y-2 rounded-xl border border-ink-100 bg-ink-25 p-3 text-sm" data-testid="barcode-result">
          {res.mine && (
            <p className="flex flex-wrap items-center gap-2 font-medium text-warning-600">{t('sc.barcode.mine', { title: res.mine.title })}
              <Link href={paths.sellerProduct(l, res.mine.productId)} className="link inline-flex items-center gap-1 text-sm">{t('sc.barcode.openMine')}<ExternalLink className="size-3.5" aria-hidden /></Link></p>
          )}
          {res.match ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-ink-800"><Sparkles className="size-4 text-brand-600" aria-hidden />{t('sc.barcode.found', { title: res.match.title })}{res.match.brandName ? ` · ${res.match.brandName}` : ''}</p>
              {used ? <p className="flex items-center gap-1 text-success-700"><CheckCircle2 className="size-4" aria-hidden />{t('sc.barcode.used')}</p>
                : <button type="button" className="btn-primary px-3 py-1.5 text-sm" onClick={() => { onUse(res.match!); setUsed(true); }} data-testid="barcode-use">{t('sc.barcode.use')}</button>}
            </div>
          ) : res.outside ? (
            <div className="space-y-1" data-testid="barcode-outside">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-ink-800"><Sparkles className="size-4 text-brand-600" aria-hidden />{t('sc.barcode.outside', { source: res.outside.source, title: res.outside.title })}</p>
                {used ? <p className="flex items-center gap-1 text-success-700"><CheckCircle2 className="size-4" aria-hidden />{t('sc.barcode.used')}</p>
                  : <button type="button" className="btn-primary px-3 py-1.5 text-sm" data-testid="barcode-use-outside" onClick={() => {
                    const o = res.outside!;
                    onUse({ title: o.title, titleAr: o.titleAr, shortDescription: null, shortDescriptionAr: null, description: null, descriptionAr: null, brandId: o.brandId, brandName: o.brandName, categoryId: '', categoryName: '', warrantyMonths: null });
                    setUsed(true);
                  }}>{t('sc.barcode.use')}</button>}
              </div>
              <p className="hint">{t('sc.barcode.outsideNote')}</p>
            </div>
          ) : !res.mine && <p className="text-ink-600">{t('sc.barcode.none')}</p>}
        </div>
      )}
    </div>
  );
}
