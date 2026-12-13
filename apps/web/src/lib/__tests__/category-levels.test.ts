import { describe, expect, it } from 'vitest';
import { swatchFor } from '../colors';
import { hasFilters, optionValues, parseListing, toApiParams, toUrlParams } from '../listing';
import { readSizes, sizeScope, withSizes, writeSizes } from '../size-memory';

describe('size and colour in the URL', () => {
  it('parses, keeps safe values only, and writes back', () => {
    const q = parseListing({ size: '42, 43,42', color: 'Black,أسود' });
    expect(q.sizes).toEqual(['42', '43']);
    expect(q.colors).toEqual(['Black', 'أسود']);
    expect(hasFilters(q)).toBe(true);
    expect(toUrlParams(q)).toMatchObject({ size: '42,43', color: 'Black,أسود' });
    expect(toApiParams(q, 2)).toMatchObject({ sizes: '42,43', colors: 'Black,أسود' });
    expect(optionValues('<script>,ok')).toEqual(['ok']);
  });

  it('"every size" is kept in links so a remembered size is not put back', () => {
    const q = parseListing({ size: 'all' });
    expect(q.sizes).toEqual([]);
    expect(q.allSizes).toBe(true);
    expect(hasFilters(q)).toBe(false);
    expect(toUrlParams({ ...q, brands: ['nike'] })).toMatchObject({ size: 'all', brands: 'nike' });
    expect(toUrlParams({ ...q, sizes: ['42'] }).size).toBe('42');
  });
});

describe('your size', () => {
  it('one entry per department, newest kept, bad cookies ignored', () => {
    expect(sizeScope([{ slug: 'shoes' }, { slug: 'men-shoes' }, { slug: 'men-sneakers' }])).toBe('shoes/men-shoes');
    expect(sizeScope([{ slug: 'shoes' }])).toBe('shoes');
    let m = withSizes({}, 'shoes/men-shoes', ['42']);
    m = withSizes(m, 'fashion/women-fashion', ['M']);
    expect(readSizes(writeSizes(m))).toEqual({ 'shoes/men-shoes': ['42'], 'fashion/women-fashion': ['M'] });
    expect(withSizes(m, 'shoes/men-shoes', [])).toEqual({ 'fashion/women-fashion': ['M'] });
    expect(readSizes('not json')).toEqual({});
    expect(readSizes(encodeURIComponent(JSON.stringify({ '../x': ['1'], ok: [1, '42'] })))).toEqual({ ok: ['42'] });
    let many = {};
    for (let i = 0; i < 25; i++) many = withSizes(many, `d${i}`, ['1']);
    expect(Object.keys(many)).toHaveLength(20);
    expect(Object.keys(many)[19]).toBe('d24');
  });
});

describe('colour swatches', () => {
  it('known names in English and Arabic; unknown names get none', () => {
    expect(swatchFor('Black')).toBe('#111111');
    expect(swatchFor('Navy blue')).toBe('#1e3a8a');
    expect(swatchFor('أحمر')).toBe('#dc2626');
    expect(swatchFor('Off-white')).toBe('#f5f0e1');
    expect(swatchFor('Galaxy')).toBeNull();
  });
});
