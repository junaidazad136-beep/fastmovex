import { BadRequestException, HttpException, HttpStatus, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CacheService } from '../cache/cache.service';
import { SellerContext } from '../common/auth-user';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { validateUpload } from '../storage/file-validation';

/** What the form gets back. Every field may be empty: the seller checks and completes it. Never a price. */
export interface ProductDraft {
  title: string;
  titleAr: string;
  shortDescription: string;
  shortDescriptionAr: string;
  description: string;
  descriptionAr: string;
  categoryId: string | null;
  brandId: string | null;
  /** the photos did not show clearly what the product is */
  unclear: boolean;
}

export const AI_MAX_PHOTOS = 3;
const TIMEOUT_MS = 30_000;
const TOOL = 'product_draft';

const SYSTEM = `You write product listings for FastMoveX, an online marketplace in Qatar.
Look at the seller's photos and fill in the listing with the ${TOOL} tool.
Rules:
- Describe only what the photos show or what is printed on the product or its box. Never invent specifications (capacity, wattage, material, size) you cannot see.
- Title: brand (if visible) + product + the key visible detail, at most 80 characters, no marketing words, no emoji, no prices.
- Short line: one plain sentence about what it is for, at most 140 characters.
- Description: 3 to 6 short lines, each starting with "- ", plain facts a shopper needs. No prices, no delivery promises, no contact details.
- Arabic fields: natural Modern Standard Arabic for Gulf shoppers, the same meaning as the English. Keep brand and model names in Latin letters.
- Category: the number of the most specific matching category from the list. Brand: the number from the list only if that brand is clearly visible, otherwise 0.
- If the photos do not show clearly what the product is, set unclear to true and leave the text fields empty.`;

const clip = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+\n/g, '\n').trim().slice(0, max) : '');

@Injectable()
export class AiDraftService {
  private readonly log = new Logger(AiDraftService.name);
  private readonly provider: 'anthropic' | 'fake' | 'off';
  private readonly key?: string;
  private readonly model: string;
  private readonly dailyLimit: number;

  constructor(private readonly prisma: PrismaService, private readonly cache: CacheService, config: ConfigService<Env, true>) {
    this.provider = config.get('AI_PROVIDER', { infer: true });
    this.key = config.get('ANTHROPIC_API_KEY', { infer: true });
    this.model = config.get('AI_MODEL', { infer: true });
    this.dailyLimit = config.get('AI_DAILY_LIMIT', { infer: true });
  }

  get enabled() {
    return this.provider === 'fake' || (this.provider === 'anthropic' && !!this.key);
  }

  private usageKey(s: SellerContext) {
    return `ai-draft:${s.id}:${new Date().toISOString().slice(0, 10)}`;
  }

  async status(s: SellerContext) {
    const used = (await this.cache.get<number>(this.usageKey(s))) ?? 0;
    return { enabled: this.enabled, maxPhotos: AI_MAX_PHOTOS, usedToday: used, dailyLimit: this.dailyLimit };
  }

  async draft(s: SellerContext, files: Express.Multer.File[] | undefined): Promise<ProductDraft> {
    if (!this.enabled) throw new ServiceUnavailableException('Photo to product is not switched on yet');
    if (!files?.length) throw new BadRequestException('Add at least one photo');
    if (files.length > AI_MAX_PHOTOS) throw new BadRequestException(`At most ${AI_MAX_PHOTOS} photos`);
    const photos = files.map((f) => validateUpload(f, 'image'));

    const key = this.usageKey(s);
    const used = (await this.cache.get<number>(key)) ?? 0;
    if (used >= this.dailyLimit) throw new HttpException(`Daily limit reached (${this.dailyLimit} AI drafts). Try again tomorrow.`, HttpStatus.TOO_MANY_REQUESTS);
    await this.cache.set(key, used + 1, 26 * 3600);

    const [categories, brands] = await Promise.all([
      this.prisma.category.findMany({ where: { isActive: true }, select: { id: true, name: true, parentId: true }, orderBy: [{ depth: 'asc' }, { sortOrder: 'asc' }] }),
      this.prisma.brand.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' }, take: 500 }),
    ]);
    const byId = new Map(categories.map((c) => [c.id, c]));
    const pathOf = (c: (typeof categories)[number]) => {
      const names = [c.name];
      for (let p = c.parentId && byId.get(c.parentId), i = 0; p && i < 6; p = p.parentId ? byId.get(p.parentId) : undefined, i++) names.unshift(p.name);
      return names.join(' > ');
    };

    let raw: Record<string, unknown>;
    try {
      raw = this.provider === 'fake'
      ? { title: 'Wireless earbuds with charging case', titleAr: 'سماعات أذن لاسلكية مع علبة شحن', shortDescription: 'Compact earbuds for calls and music on the go.', shortDescriptionAr: 'سماعات صغيرة للمكالمات والموسيقى أثناء التنقل.', description: '- Wireless earbuds\n- Charging case included\n- White colour', descriptionAr: '- سماعات أذن لاسلكية\n- علبة شحن مرفقة\n- اللون أبيض', category: categories.length ? 1 : 0, brand: 0, unclear: false }
      : await this.callAnthropic(photos, categories.map((c, i) => `${i + 1}: ${pathOf(c)}`).join('\n'), brands.map((b, i) => `${i + 1}: ${b.name}`).join('\n'));
    } catch (e) {
      await this.cache.set(key, used, 26 * 3600); // a failed try does not count
      throw e;
    }

    const cat = Number(raw.category);
    const brand = Number(raw.brand);
    const unclear = raw.unclear === true;
    return {
      title: unclear ? '' : clip(raw.title, 200),
      titleAr: unclear ? '' : clip(raw.titleAr, 200),
      shortDescription: unclear ? '' : clip(raw.shortDescription, 300),
      shortDescriptionAr: unclear ? '' : clip(raw.shortDescriptionAr, 300),
      description: unclear ? '' : clip(raw.description, 4000),
      descriptionAr: unclear ? '' : clip(raw.descriptionAr, 4000),
      categoryId: Number.isInteger(cat) && cat >= 1 && cat <= categories.length ? categories[cat - 1].id : null,
      brandId: Number.isInteger(brand) && brand >= 1 && brand <= brands.length ? brands[brand - 1].id : null,
      unclear,
    };
  }

  private async callAnthropic(photos: { buffer: Buffer; mime: string }[], categoryList: string, brandList: string): Promise<Record<string, unknown>> {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    const str = { type: 'string' };
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal: ctl.signal,
        headers: { 'x-api-key': this.key!, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({
          model: this.model,
          max_tokens: 1500,
          system: SYSTEM,
          tools: [{
            name: TOOL,
            description: 'The product listing written from the photos.',
            input_schema: {
              type: 'object',
              properties: { title: str, titleAr: str, shortDescription: str, shortDescriptionAr: str, description: str, descriptionAr: str, category: { type: 'integer' }, brand: { type: 'integer' }, unclear: { type: 'boolean' } },
              required: ['title', 'titleAr', 'shortDescription', 'shortDescriptionAr', 'description', 'descriptionAr', 'category', 'brand', 'unclear'],
            },
          }],
          tool_choice: { type: 'tool', name: TOOL },
          messages: [{
            role: 'user',
            content: [
              ...photos.map((p) => ({ type: 'image', source: { type: 'base64', media_type: p.mime, data: p.buffer.toString('base64') } })),
              { type: 'text', text: `Categories:\n${categoryList}\n\nBrands (0 = none visible):\n${brandList || '(none)'}` },
            ],
          }],
        }),
      });
      if (res.status === 401 || res.status === 403) { this.log.error('Anthropic refused the key (check ANTHROPIC_API_KEY)'); throw new ServiceUnavailableException('Photo to product is not available right now'); }
      if (!res.ok) { this.log.warn(`Anthropic ${res.status}: ${(await res.text()).slice(0, 300)}`); throw new ServiceUnavailableException('Photo to product is busy. Try again in a minute.'); }
      const body = (await res.json()) as { content?: { type: string; name?: string; input?: Record<string, unknown> }[] };
      const out = body.content?.find((c) => c.type === 'tool_use' && c.name === TOOL)?.input;
      if (!out) throw new ServiceUnavailableException('Photo to product could not read these photos. Try clearer photos.');
      return out;
    } catch (e) {
      if (e instanceof HttpException) throw e;
      this.log.warn(`Anthropic call failed: ${(e as Error).message}`);
      throw new ServiceUnavailableException('Photo to product is busy. Try again in a minute.');
    } finally {
      clearTimeout(timer);
    }
  }
}
