import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createLayer, createMemoryDataAdapter, createStarterPageLayers } from '@lololabs/ycode-core';
import { compilePageCss, createYcodeNextHandler, loadYcodePage } from '../index';

describe('@lololabs/ycode-next', () => {
  it('compiles Tailwind v4 CSS rules for Ycode layer trees', async () => {
    const layers = [
      createLayer('section', {
        classes: 'bg-slate-900 text-white p-8 rounded-2xl',
      }),
    ];

    const css = await compilePageCss(layers);
    assert.ok(css.includes('bg-slate-900'));
    assert.ok(css.includes('padding'));
    assert.ok(css.includes('border-radius'));
  });

  it('dispatches Next.js catch-all requests, compiles CSS on publish, and loads published pages', async () => {
    const adapter = createMemoryDataAdapter();
    const { GET, POST, PUT, server } = createYcodeNextHandler({
      dataAdapter: adapter,
      basePath: '/api/ycode',
    });

    const health = await GET(new Request('http://localhost/api/ycode/health'));
    assert.equal(health.status, 200);

    const layers = createStarterPageLayers();
    const putRes = await PUT(
      new Request('http://localhost/api/ycode/pages/page_home/layers', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ layers }),
      }),
    );
    assert.equal(putRes.status, 200);

    const pubRes = await POST(
      new Request('http://localhost/api/ycode/pages/page_home/publish', {
        method: 'POST',
      }),
    );
    assert.equal(pubRes.status, 200);
    const pubJson = await pubRes.json() as { pageLayers: { generated_css?: string } };
    assert.ok(pubJson.pageLayers.generated_css && pubJson.pageLayers.generated_css.length > 50);

    const loaded = await loadYcodePage(server, []);
    assert.ok(loaded);
    assert.equal(loaded.page.slug, '/');
    assert.ok(loaded.generatedCss.includes('bg-white'));
  });
});
