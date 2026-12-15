import { HttpException, ServiceUnavailableException } from '@nestjs/common';
import { MemoryCacheService } from '../src/cache/cache.service';
import { AiDraftService } from '../src/products/ai-draft.service';

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40, 1)]);
const photo = (buffer = JPEG) => ({ buffer, size: buffer.length, originalname: 'p.jpg', mimetype: 'image/jpeg' }) as Express.Multer.File;
const seller = { id: 'seller-1', status: 'APPROVED', countryCode: 'QA' };
const cats = [
  { id: 'c-el', name: 'Electronics', parentId: null },
  { id: 'c-audio', name: 'Audio', parentId: 'c-el' },
];
const prisma = {
  category: { findMany: jest.fn(async () => cats) },
  brand: { findMany: jest.fn(async () => [{ id: 'b-anker', name: 'Anker' }]) },
};
const make = (env: Record<string, unknown>) =>
  new AiDraftService(prisma as never, new MemoryCacheService(), { get: (k: string) => ({ AI_MODEL: 'claude-haiku-5-5', AI_DAILY_LIMIT: 2, ...env })[k] } as never);

afterEach(() => jest.restoreAllMocks());

describe('AiDraftService', () => {
  it('is off without a key, and says so', async () => {
    const s = make({ AI_PROVIDER: 'anthropic' });
    expect(s.enabled).toBe(false);
    await expect(s.draft(seller, [photo()])).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('refuses no photos, too many photos and files that are not images', async () => {
    const s = make({ AI_PROVIDER: 'fake' });
    await expect(s.draft(seller, [])).rejects.toThrow('at least one photo');
    await expect(s.draft(seller, [photo(), photo(), photo(), photo()])).rejects.toThrow('At most 3');
    await expect(s.draft(seller, [photo(Buffer.from('<svg>hello world</svg>'))])).rejects.toThrow('Unsupported file');
  });

  it('maps the model answer to real ids, never a price, and counts the daily limit', async () => {
    const fetchMock = jest.spyOn(global, 'fetch').mockImplementation(async (_url, init) => {
      const body = JSON.parse(String((init as RequestInit).body));
      expect(body.model).toBe('claude-haiku-5-5');
      expect(body.messages[0].content[0]).toMatchObject({ type: 'image', source: { media_type: 'image/jpeg' } });
      expect(body.messages[0].content.at(-1).text).toContain('2: Electronics > Audio');
      return new Response(JSON.stringify({ content: [{ type: 'tool_use', name: 'product_draft', input: {
        title: 'Anker Soundcore earbuds', titleAr: 'سماعات أنكر', shortDescription: 'Earbuds', shortDescriptionAr: 'سماعات',
        description: '- White', descriptionAr: '- أبيض', category: 2, brand: 1, unclear: false, priceMinor: 999,
      } }] }), { status: 200 });
    });
    const s = make({ AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'sk-ant-test-key-1234567890' });
    const d = await s.draft(seller, [photo()]);
    expect(d).toMatchObject({ title: 'Anker Soundcore earbuds', categoryId: 'c-audio', brandId: 'b-anker', unclear: false });
    expect(d).not.toHaveProperty('priceMinor');
    await s.draft(seller, [photo()]);
    await expect(s.draft(seller, [photo()])).rejects.toBeInstanceOf(HttpException); // limit 2
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('drops a category number that is not on the list, and a failed call does not use up the limit', async () => {
    jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response('overloaded', { status: 529 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ content: [{ type: 'tool_use', name: 'product_draft', input: { title: 'X', category: 99, brand: 0, unclear: false } }] })));
    const s = make({ AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'sk-ant-test-key-1234567890' });
    await expect(s.draft(seller, [photo()])).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect((await s.status(seller)).usedToday).toBe(0);
    const d = await s.draft(seller, [photo()]);
    expect(d.categoryId).toBeNull();
    expect(d.brandId).toBeNull();
  });

  it('leaves everything empty when the photos are unclear', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ content: [{ type: 'tool_use', name: 'product_draft', input: { title: 'Maybe a box', category: 1, brand: 0, unclear: true } }] })));
    const d = await make({ AI_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'sk-ant-test-key-1234567890' }).draft(seller, [photo()]);
    expect(d).toMatchObject({ unclear: true, title: '', description: '' });
  });
});
