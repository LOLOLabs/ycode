import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { z } from 'zod';
import {
  collectTailwindCandidates,
  createBlockLayer,
  createLayer,
  createMemoryDataAdapter,
  createStarterPageLayers,
  createYcodeServer,
  defineYcodePlugin,
  duplicateLayerById,
  findLayerById,
  insertLayer,
  moveLayer,
  PluginRegistry,
  removeLayerById,
  updateLayerById,
} from '../index';

describe('@lololabs/ycode-core', () => {
  it('performs immutable layer tree CRUD and Tailwind candidate extraction', () => {
    const initial = createStarterPageLayers();
    const card = createLayer('div', {
      id: 'card_1',
      customName: 'Card',
      classes: 'rounded-xl bg-slate-900 p-6 text-white',
    });

    const withCard = insertLayer(initial, 'body', card);
    assert.ok(findLayerById(withCard, 'card_1'));
    assert.equal(findLayerById(initial, 'card_1'), null);

    const updated = updateLayerById(withCard, 'card_1', (layer) => ({
      ...layer,
      classes: 'rounded-2xl bg-indigo-600 p-8',
    }));
    assert.equal(findLayerById(updated, 'card_1')?.classes, 'rounded-2xl bg-indigo-600 p-8');

    const { layers: duped, duplicatedId } = duplicateLayerById(updated, 'card_1');
    assert.ok(duplicatedId);
    assert.ok(findLayerById(duped, duplicatedId));

    const moved = moveLayer(duped, duplicatedId, 'body', 0);
    const body = findLayerById(moved, 'body');
    assert.equal(body?.children?.[0]?.id, duplicatedId);

    const removed = removeLayerById(moved, 'card_1');
    assert.equal(findLayerById(removed, 'card_1'), null);

    const candidates = collectTailwindCandidates(removed);
    assert.ok(candidates.includes('rounded-2xl'));
    assert.ok(candidates.includes('bg-indigo-600'));
  });

  it('creates block layers with default props from schema', () => {
    const block = createBlockLayer({
      type: 'pricing-card',
      label: 'Pricing Card',
      defaultClasses: 'p-6 border rounded-xl',
      propsSchema: {
        price: { type: 'text', label: 'Price', defaultValue: '$29' },
        highlighted: { type: 'boolean', label: 'Highlighted', defaultValue: true },
      },
    });

    assert.equal(block.blockType, 'pricing-card');
    assert.deepEqual(block.blockProps, { price: '$29', highlighted: true });
  });

  it('validates plugin dependencies, cycles, and hook execution order', async () => {
    const calls: string[] = [];
    const base = defineYcodePlugin({
      id: 'base-plugin',
      name: 'Base',
      server: {
        hooks: {
          onBeforeSavePage: ({ layers }) => {
            calls.push('base:before');
            return layers;
          },
        },
      },
    });
    const child = defineYcodePlugin({
      id: 'child-plugin',
      name: 'Child',
      requires: ['base-plugin'],
      server: {
        hooks: {
          onBeforeSavePage: ({ layers }) => {
            calls.push('child:before');
            return layers;
          },
        },
      },
    });

    const registry = new PluginRegistry([child, base]);
    assert.deepEqual(
      registry.getPlugins().map((p) => p.id),
      ['base-plugin', 'child-plugin'],
    );

    const adapter = createMemoryDataAdapter();
    const server = createYcodeServer({ dataAdapter: adapter, plugins: [child, base] });
    await registry.runBeforeSavePage('page_home', [], (pid) =>
      server.createPluginContext(pid, {}),
    );
    assert.deepEqual(calls, ['base:before', 'child:before']);

    assert.throws(
      () => new PluginRegistry([child]),
      /requires plugin "base-plugin"/,
    );

    const cycleA = defineYcodePlugin({ id: 'a', name: 'A', requires: ['b'] });
    const cycleB = defineYcodePlugin({ id: 'b', name: 'B', requires: ['a'] });
    assert.throws(() => new PluginRegistry([cycleA, cycleB]), /Circular plugin dependency/);
  });

  it('isolates multi-tenant data inside MemoryDataAdapter', async () => {
    const adapter = createMemoryDataAdapter();
    await adapter.createPage({ name: 'Tenant A Page', slug: '/tenant-a' }, { tenantId: 't_a' });

    const pagesA = await adapter.listPages({ tenantId: 't_a' });
    const pagesB = await adapter.listPages({ tenantId: 't_b' });

    assert.ok(pagesA.some((p) => p.slug === '/tenant-a'));
    assert.equal(pagesB.some((p) => p.slug === '/tenant-a'), false);
  });

  it('serves core routes, auth guard, and custom plugin routes via Web Request/Response', async () => {
    const customPlugin = defineYcodePlugin({
      id: 'pricing',
      name: 'Pricing',
      server: {
        agentTools: [
          {
            name: 'ping_pricing',
            description: 'Ping pricing',
            inputSchema: { note: z.string() },
            execute: async ({ note }) => ({
              content: [{ type: 'text', text: `pong:${String(note)}` }],
            }),
          },
        ],
        routes: [
          {
            method: 'GET',
            path: '/plans',
            handler: async () => new Response(JSON.stringify({ plans: ['Starter', 'Pro'] }), {
              headers: { 'content-type': 'application/json' },
            }),
          },
        ],
      },
    });

    const server = createYcodeServer({
      dataAdapter: createMemoryDataAdapter(),
      plugins: [customPlugin],
      basePath: '/api/ycode',
      authAdapter: {
        async resolveUser(req) {
          return req.headers.get('authorization') === 'Bearer secret'
            ? { id: 'u_1', role: 'admin' }
            : null;
        },
        canAccess(user) {
          return Boolean(user);
        },
      },
    });

    // Public health check passes without auth
    const healthRes = await server.handleRequest(new Request('http://localhost/api/ycode/health'));
    assert.equal(healthRes.status, 200);
    const healthBody = await healthRes.json() as { ok: boolean; plugins: string[] };
    assert.equal(healthBody.ok, true);
    assert.deepEqual(healthBody.plugins, ['pricing']);

    // Protected route blocks unauthenticated requests
    const unauthRes = await server.handleRequest(new Request('http://localhost/api/ycode/pages'));
    assert.equal(unauthRes.status, 401);

    // Authenticated requests succeed
    const pagesRes = await server.handleRequest(
      new Request('http://localhost/api/ycode/pages', {
        headers: { authorization: 'Bearer secret' },
      }),
    );
    assert.equal(pagesRes.status, 200);
    const { pages } = await pagesRes.json() as { pages: Array<{ id: string; error_page?: number | null }> };
    assert.equal(pages.filter((p) => p.error_page === null).length, 1);
    assert.deepEqual(
      pages.filter((p) => p.error_page !== null).map((p) => p.error_page).sort(),
      [404, 500],
    );

    // Custom plugin route is mounted at /plugins/pricing/plans
    const plansRes = await server.handleRequest(
      new Request('http://localhost/api/ycode/plugins/pricing/plans', {
        headers: { authorization: 'Bearer secret' },
      }),
    );
    assert.equal(plansRes.status, 200);
    assert.deepEqual(await plansRes.json(), { plans: ['Starter', 'Pro'] });

    // Google Fonts catalog and dynamic settings endpoints work cleanly
    const fontsRes = await server.handleRequest(
      new Request('http://localhost/api/ycode/fonts/google', {
        headers: { authorization: 'Bearer secret' },
      }),
    );
    assert.equal(fontsRes.status, 200);
    const fontsBody = await fontsRes.json() as { data: Array<{ family: string }> };
    assert.ok(Array.isArray(fontsBody.data) && fontsBody.data.some((f) => f.family === 'Inter'));

    const putCssRes = await server.handleRequest(
      new Request('http://localhost/api/ycode/settings/draft_css', {
        method: 'PUT',
        headers: {
          authorization: 'Bearer secret',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ value: '.test { color: red; }' }),
      }),
    );
    assert.equal(putCssRes.status, 200);

    const getCssRes = await server.handleRequest(
      new Request('http://localhost/api/ycode/settings/draft_css', {
        headers: { authorization: 'Bearer secret' },
      }),
    );
    assert.equal(getCssRes.status, 200);
    assert.deepEqual(await getCssRes.json(), { data: '.test { color: red; }' });
  });
});
