/**
 * A swatch colour for a colour name sellers type ("Black", "Navy blue", "أسود"). Unknown names get no swatch (the name
 * alone is shown), never a wrong colour. Exported for tests.
 */
const NAMED: [RegExp, string][] = [
  [/multi|mix|assorted|rainbow|متعدد/i, 'conic-gradient(#ef4444,#f59e0b,#22c55e,#3b82f6,#a855f7,#ef4444)'],
  [/rose ?gold/i, '#d4a59a'],
  [/off.?white|ivory|cream|كريمي/i, '#f5f0e1'],
  [/white|أبيض/i, '#ffffff'],
  [/black|أسود/i, '#111111'],
  [/charcoal/i, '#36454f'],
  [/silver|فضي/i, '#c0c0c0'],
  [/gr[ae]y|رمادي/i, '#9ca3af'],
  [/gold|ذهبي/i, '#d4af37'],
  [/maroon|burgundy|wine|خمري/i, '#7f1d1d'],
  [/red|أحمر/i, '#dc2626'],
  [/pink|rose|وردي/i, '#ec4899'],
  [/purple|violet|lilac|lavender|بنفسجي/i, '#8b5cf6'],
  [/navy|كحلي/i, '#1e3a8a'],
  [/sky|light blue|baby blue|سماوي/i, '#7dd3fc'],
  [/teal|turquoise|فيروزي/i, '#14b8a6'],
  [/blue|أزرق/i, '#2563eb'],
  [/olive|زيتي/i, '#6b7a2a'],
  [/mint/i, '#a7f3d0'],
  [/green|أخضر/i, '#16a34a'],
  [/yellow|mustard|أصفر/i, '#facc15'],
  [/orange|برتقالي/i, '#f97316'],
  [/beige|nude|sand|khaki|camel|tan|بيج/i, '#d6c2a1'],
  [/brown|chocolate|coffee|بني/i, '#7c4a2d'],
  [/transparent|clear|شفاف/i, 'repeating-conic-gradient(#e5e7eb 0 25%,#fff 0 50%) 50%/8px 8px'],
];

export function swatchFor(name: string): string | null {
  for (const [re, css] of NAMED) if (re.test(name)) return css;
  return null;
}
