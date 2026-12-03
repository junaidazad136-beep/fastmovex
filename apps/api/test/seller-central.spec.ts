import { casePriority, caseCategory } from '../src/sellers/central';
import { redact } from '../src/sellers/messages';
import { hashInvite, maskContact } from '../src/sellers/team';

describe('Seller Central helpers', () => {
  it('payment and account cases jump the queue', () => {
    expect(casePriority('payment')).toBe('HIGH');
    expect(casePriority('account')).toBe('HIGH');
    expect(casePriority('listing')).toBe('NORMAL');
    expect(caseCategory('order')).toBe('seller:order');
  });

  describe('order messages hide contact details', () => {
    it.each([
      ['call me on 5555 1234', 'call me on [number hidden]'],
      ['+974 3312 4567 please', '[number hidden] please'],
      ['mail a.b@gmail.com', 'mail [email hidden]'],
      ['see https://example.com/x', 'see [link hidden]'],
      ['wa.me/97455551234', '[link hidden]'],
    ])('%s', (input, out) => {
      expect(redact(input)).toEqual({ text: out, hidden: true });
    });
    it('leaves normal text, order numbers and prices alone', () => {
      expect(redact('Order FMX-QA-261203-AB12CD, size 42, QAR 149.00, 2 pieces')).toEqual({ text: 'Order FMX-QA-261203-AB12CD, size 42, QAR 149.00, 2 pieces', hidden: false });
    });
  });

  it('invitation codes are stored only as a hash; contacts are masked', () => {
    expect(hashInvite('abc')).toMatch(/^[0-9a-f]{64}$/);
    expect(hashInvite('abc')).not.toContain('abc');
    expect(maskContact('ahmed@shop.qa')).toBe('ah…@shop.qa');
    expect(maskContact('+97455551234')).toBe('+974 ••••1234');
  });
});
