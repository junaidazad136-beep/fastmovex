import { buildTree } from '../src/categories/categories.service';
import { buildBaseQuery, sizeRank, sortSizes } from '../src/search/postgres-search.engine';
import { optionList } from '../src/search/search.service';

const sqlText = (s: { sql?: string; strings?: readonly string[] }) => (s as { sql: string }).sql ?? (s.strings ?? []).join('?');
const base = { countryCode: 'QA', limit: 24, offset: 0, sort: 'relevance' as const };

describe('Categories with levels, size and colour filters', () => {
  it('sizes read like a shop: letters in order, then numbers, then the rest', () => {
    const list = ['L', '42', 'XS', '36.5', 'M', '40', 'One size', 'XXL', 's', '100 ml'].map((value) => ({ value }));
    expect(sortSizes(list).map((x) => x.value)).toEqual(['XS', 's', 'M', 'L', 'XXL', '36.5', '40', '42', '100 ml', 'One size']);
    expect(sizeRank('41,5')[1]).toBe(41.5);
  });

  it('size and colour lists from the URL are trimmed, unique and limited', () => {
    expect(optionList(' 42, 43,,42 ')).toEqual(['42', '43']);
    expect(optionList('')).toBeUndefined();
    expect(optionList('x'.repeat(31))).toBeUndefined();
    expect(optionList(Array.from({ length: 30 }, (_, i) => String(i)).join(','))).toHaveLength(20);
  });

  it('size filter: in-stock variants with that size, values bound (never pasted into SQL)', () => {
    const q = buildBaseQuery({ ...base, sizes: ['42', 'M'], colors: ['Black'] });
    const text = sqlText(q);
    expect(text).toContain('jsonb_each_text(v."optionValues")');
    expect(text).toContain(`LIKE '%size%'`);
    expect(text).toContain(`IN ('color', 'colour')`);
    expect(text).not.toContain('Black');
    expect(q.values).toContainEqual(['42', 'm']);
    expect(q.values).toContainEqual(['black']);
    expect(sqlText(buildBaseQuery(base))).not.toContain('optionValues');
  });

  it('the tree carries the short tab names', () => {
    const tree = buildTree([
      { id: 'a', parentId: null, slug: 'shoes', name: 'Shoes', nameAr: 'أحذية', iconKey: null, sortOrder: 0 },
      { id: 'b', parentId: 'a', slug: 'men-shoes', name: "Men's shoes", nameAr: 'أحذية رجالية', shortName: 'Men', shortNameAr: 'رجالي', iconKey: null, sortOrder: 10 },
    ], () => null);
    expect(tree[0].children[0]).toMatchObject({ slug: 'men-shoes', shortName: 'Men', shortNameAr: 'رجالي' });
    expect(tree[0].shortName).toBeNull();
  });
});
