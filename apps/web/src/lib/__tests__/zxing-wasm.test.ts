import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ZXING_WASM_VERSION } from 'zxing-wasm/reader';

describe('barcode reader', () => {
  it('ships the zxing .wasm for the installed version (copy node_modules/zxing-wasm/dist/reader/zxing_reader.wasm after an upgrade)', () => {
    expect(existsSync(join(process.cwd(), 'public/vendor', `zxing_reader-${ZXING_WASM_VERSION}.wasm`))).toBe(true);
  });
});
