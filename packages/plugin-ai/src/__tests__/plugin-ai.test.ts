import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { z } from 'zod';
import {
  createMemoryDataAdapter,
  createYcodeServer,
  defineYcodePlugin,
  flattenLayers,
  insertLayer,
} from '@lololabs/ycode-core';
import {
  aiServerPlugin,
  createMockProvider,
  createYcodeAiHandler,
  runYcodeAgent,
  type RuntimeEvent,
} from '../server/index';
import { createAiPlugin } from '../client/plugin';

describe('@lololabs/ycode-plugin-ai', () => {
  it('discovers and executes core tools + 3rd-party plugin tools, emits page_changed with layersBefore, and streams SSE', async () => {
    const pricingPlugin = defineYcodePlugin({
      id: 'pricing',
      name: 'Pricing',
      blocks: [
        {
          type: 'pricing-card',
          label: 'Pricing Card',
          defaultProps: { title: 'Pro', price: '$29' },
        },
      ],
      server: {
        agentPrompt: 'You have a custom pricing block plugin installed.',
        agentTools: [
          {
            name: 'add_pricing_section',
            description: 'Insert a pricing card block onto a page',
            inputSchema: {
              pageId: z.string(),
              title: z.string(),
              price: z.string(),
            },
            execute: async (args, ctx) => {
              const pl = await ctx.dataAdapter.getPageLayers(
                String(args.pageId),
                { published: false },
                ctx.requestContext,
              );
              const layers = pl?.layers ?? [];
              const next = insertLayer(layers, 'body', {
                id: 'pricing_block_1',
                name: 'div',
                classes: 'p-6',
                blockType: 'pricing-card',
                blockProps: { title: args.title, price: args.price },
              });
              await ctx.dataAdapter.savePageLayers(
                String(args.pageId),
                next,
                { published: false },
                ctx.requestContext,
              );
              return { content: [{ type: 'text', text: 'Added pricing section' }] };
            },
          },
        ],
      },
    });

    const mockProvider = createMockProvider([
      [
        {
          type: 'tool_use',
          id: 'call_1',
          name: 'add_layer',
          input: {
            pageId: 'page_home',
            name: 'heading',
            text: 'Transparent Pricing',
            classes: 'text-3xl font-bold',
          },
        },
        {
          type: 'tool_use',
          id: 'call_2',
          name: 'add_pricing_section',
          input: {
            pageId: 'page_home',
            title: 'Growth',
            price: '$49/mo',
          },
        },
        { type: 'message_stop', stopReason: 'tool_use', usage: { inputTokens: 100, outputTokens: 40 } },
      ],
      [
        { type: 'text_delta', text: 'Done! Added heading and Growth pricing card.' },
        { type: 'message_stop', stopReason: 'end_turn', usage: { inputTokens: 150, outputTokens: 20 } },
      ],
    ]);

    const dataAdapter = createMemoryDataAdapter();
    const server = createYcodeServer({
      dataAdapter,
      plugins: [
        aiServerPlugin({
          resolveProvider: () => ({ provider: mockProvider, model: 'mock-1' }),
        }),
        pricingPlugin,
      ],
    });

    // 1. Check GET /api/ycode/ai/status
    const statusRes = await server.handleRequest(new Request('http://localhost/api/ycode/ai/status'));
    assert.equal(statusRes.status, 200);
    const statusJson = await statusRes.json() as { configured: boolean; toolCount: number };
    assert.equal(statusJson.configured, true);
    assert.ok(statusJson.toolCount >= 11);

    // 2. Headless runYcodeAgent execution
    const events: RuntimeEvent[] = [];
    for await (const ev of runYcodeAgent({
      server,
      provider: mockProvider,
      model: 'mock-1',
      pageId: 'page_home',
      messages: [{ role: 'user', content: [{ type: 'text', text: 'Add pricing' }] }],
    })) {
      events.push(ev);
    }

    const pageChanged = events.find((e): e is Extract<RuntimeEvent, { type: 'page_changed' }> =>
      e.type === 'page_changed',
    );
    assert.ok(pageChanged);
    assert.equal(pageChanged.pageId, 'page_home');
    assert.ok(pageChanged.layersBefore);
    assert.ok(flattenLayers(pageChanged.layers).some((l) => l.blockType === 'pricing-card'));
    assert.equal(
      flattenLayers(pageChanged.layersBefore!).some((l) => l.blockType === 'pricing-card'),
      false,
    );

    // 3. SSE /api/ycode/ai/chat endpoint
    const chatRes = await server.handleRequest(
      new Request('http://localhost/api/ycode/ai/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prompt: 'Hello', pageId: 'page_home' }),
      }),
    );
    assert.equal(chatRes.status, 200);
    assert.ok(chatRes.headers.get('content-type')?.includes('text/event-stream'));
    const sseBody = await chatRes.text();
    assert.ok(sseBody.includes('"type":"text"'));
    assert.ok(sseBody.includes('"type":"done"'));

    // 4. Verify uninstalled plugin tools are NOT exposed when plugin is omitted
    const bareServer = createYcodeServer({
      dataAdapter: createMemoryDataAdapter(),
      plugins: [aiServerPlugin()],
    });
    assert.equal(
      bareServer.getAllAgentTools().some((t) => t.name === 'add_pricing_section'),
      false,
    );
  });

  it('supports stateless Puck-style createYcodeAiHandler and createAiPlugin', async () => {
    const plugin = createAiPlugin({ host: '/api/ycode-ai', title: 'Studio AI' });
    assert.equal(plugin.id, 'ai-agent');
    assert.equal((plugin.client as { aiEndpoint?: string })?.aiEndpoint, '/api/ycode-ai');

    const mockProvider = createMockProvider([
      [
        {
          type: 'tool_use',
          id: 'call_stateless_1',
          name: 'add_custom_block',
          input: {
            pageId: 'page_home',
            blockType: 'HeroBanner',
            props: { headline: 'Radiant Beauty' },
          },
        },
        { type: 'message_stop', stopReason: 'tool_use', usage: { inputTokens: 80, outputTokens: 30 } },
      ],
      [
        { type: 'text_delta', text: 'Inserted your HeroBanner component.' },
        { type: 'message_stop', stopReason: 'end_turn', usage: { inputTokens: 90, outputTokens: 15 } },
      ],
    ]);

    const handler = createYcodeAiHandler({
      config: {
        components: {
          HeroBanner: {
            label: 'Hero Banner',
            category: 'Hero & Banners',
            defaultProps: { headline: 'Default' },
            fields: {
              headline: { type: 'text', label: 'Headline' },
            },
          },
        },
      },
      context: 'We are a modern luxury beauty salon.',
      resolveProvider: () => ({ provider: mockProvider, model: 'mock-1' }),
    });

    const getRes = await handler(new Request('http://localhost/api/ycode-ai', { method: 'GET' }));
    assert.equal(getRes.status, 200);
    const getJson = await getRes.json() as { data: { configured: boolean } };
    assert.equal(getJson.data.configured, true);

    const postRes = await handler(
      new Request('http://localhost/api/ycode-ai', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          pageId: 'page_home',
          messages: [{ role: 'user', content: 'Add a HeroBanner' }],
          layers: [{ id: 'body', name: 'body', classes: 'bg-white', children: [] }],
        }),
      }),
    );

    assert.equal(postRes.status, 200);
    assert.ok(postRes.headers.get('content-type')?.includes('text/event-stream'));
    const body = await postRes.text();
    assert.ok(body.includes('"type":"page_changed"'));
    assert.ok(body.includes('"blockType":"HeroBanner"'));
    assert.ok(body.includes('"headline":"Radiant Beauty"'));
    assert.ok(body.includes('"type":"done"'));
  });

  it('supports design_brief, design/settings/link/SEO tools, GSAP animations, and Master Components', async () => {
    const mockProvider = createMockProvider([
      [
        {
          type: 'tool_use',
          id: 'call_brief',
          name: 'design_brief',
          input: {
            personality: 'quiet luxury',
            palette: '#faf6ef background, #1c1917 ink, #9d174d accent',
            typography: 'Cormorant Garamond 64px / Inter 16px',
            signature_move: 'thin hairline dividers',
            composition: 'asymmetric 60/40 hero split',
          },
        },
        {
          type: 'tool_use',
          id: 'call_batch',
          name: 'batch_operations',
          input: {
            pageId: 'page_home',
            operations: [
              {
                op: 'add_layer',
                id: 'hero_card_1',
                parentId: 'body',
                name: 'div',
                customName: 'Luxury Card',
                design: {
                  backgrounds: { backgroundColor: '#faf6ef' },
                  spacing: { padding: '32px' },
                  borders: { borderRadius: '16px' },
                },
              },
              {
                op: 'add_layer',
                id: 'hero_btn_1',
                parentId: 'hero_card_1',
                name: 'button',
                text: 'Book Now',
              },
            ],
          },
        },
        {
          type: 'tool_use',
          id: 'call_design',
          name: 'update_layer_design',
          input: {
            pageId: 'page_home',
            layerId: 'hero_btn_1',
            design: { typography: { color: '#ffffff', fontWeight: '600' }, effects: { cursor: 'pointer' } },
            uiState: 'hover',
          },
        },
        {
          type: 'tool_use',
          id: 'call_settings',
          name: 'update_layer_settings',
          input: {
            pageId: 'page_home',
            layerId: 'hero_btn_1',
            id: 'book-cta',
            customAttributes: { 'aria-label': 'Book appointment' },
          },
        },
        {
          type: 'tool_use',
          id: 'call_link',
          name: 'update_layer_link',
          input: {
            pageId: 'page_home',
            layerId: 'hero_btn_1',
            type: 'url',
            url: '/appointments',
          },
        },
        {
          type: 'tool_use',
          id: 'call_anim',
          name: 'add_animation',
          input: {
            pageId: 'page_home',
            triggerLayerId: 'hero_card_1',
            preset: 'fade-in-up',
          },
        },
        {
          type: 'tool_use',
          id: 'call_seo',
          name: 'update_page_settings',
          input: {
            pageId: 'page_home',
            seoTitle: 'Scheduly Luxury Salon',
            seoDescription: 'Book tailored beauty rituals online.',
          },
        },
        {
          type: 'tool_use',
          id: 'call_comp',
          name: 'create_component',
          input: {
            name: 'Booking Card',
            sourcePageId: 'page_home',
            sourceLayerId: 'hero_card_1',
            replaceSourceWithInstance: true,
          },
        },
        { type: 'message_stop', stopReason: 'tool_use', usage: { inputTokens: 200, outputTokens: 120 } },
      ],
      [
        { type: 'text_delta', text: 'Styled card, added fade-in-up interaction, updated SEO, and created Booking Card component.' },
        { type: 'message_stop', stopReason: 'end_turn', usage: { inputTokens: 100, outputTokens: 25 } },
      ],
    ]);

    const handler = createYcodeAiHandler({
      resolveProvider: () => ({ provider: mockProvider, model: 'mock-1' }),
    });

    const res = await handler(
      new Request('http://localhost/api/ycode-ai', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          pageId: 'page_home',
          messages: [{ role: 'user', content: 'Design a booking card with animation and make it a component' }],
          layers: [{ id: 'body', name: 'body', classes: 'bg-white', children: [] }],
        }),
      }),
    );

    assert.equal(res.status, 200);
    const sse = await res.text();
    assert.ok(sse.includes('"type":"page_changed"'));
    assert.ok(sse.includes('"type":"component_changed"'));
    assert.ok(sse.includes('"name":"Booking Card"'));
    assert.ok(sse.includes('"trigger":"scroll-into-view"'));
    assert.ok(sse.includes('"type":"done"'));
  });
});
