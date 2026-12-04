import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createBlockLayer, createLayer } from '@lololabs/ycode-core';
import { createBuilderStore, defineYcodeReactPlugin, YcodeRenderer } from '../index';

describe('@lololabs/ycode-react', () => {
  it('renders Ycode layers, CSS injection, and custom React plugin blocks via SSR', () => {
    const pricingPlugin = defineYcodeReactPlugin({
      id: 'pricing',
      name: 'Pricing',
      blocks: [
        {
          type: 'pricing-card',
          label: 'Pricing Card',
          defaultProps: { title: 'Pro', price: '$49' },
        },
      ],
      client: {
        blockRenderers: {
          'pricing-card': ({ props }) =>
            React.createElement(
              'article',
              { 'data-testid': 'pricing-card' },
              `${String(props.title)} - ${String(props.price)}`,
            ),
        },
      },
    });

    const heading = createLayer('heading', {
      settings: { tag: 'h1' },
      classes: 'text-4xl font-bold',
      variables: { text: { type: 'dynamic_text', data: { content: 'Welcome' } } },
    });
    const block = createBlockLayer(pricingPlugin.blocks![0], { title: 'Enterprise', price: '$199' });

    const html = renderToStaticMarkup(
      React.createElement(YcodeRenderer, {
        layers: [heading, block],
        plugins: [pricingPlugin],
        generatedCss: '.text-4xl{font-size:2.25rem}',
      }),
    );

    assert.ok(html.includes('<style data-ycode-css="true">.text-4xl{font-size:2.25rem}</style>'));
    assert.ok(html.includes('<h1 class="text-4xl font-bold">Welcome</h1>'));
    assert.ok(html.includes('<article data-testid="pricing-card">Enterprise - $199</article>'));
  });

  it('isolates builder store instances, supports undo/redo, and supports AI turn undo', async () => {
    const storeA = createBuilderStore(undefined, {});
    const storeB = createBuilderStore(undefined, {});

    const added = storeA.getState().addLayer('heading', null, {
      variables: { text: { type: 'dynamic_text', data: { content: 'Store A Only' } } },
    });

    const layersA = storeA.getState().pageLayers[storeA.getState().activePageId].layers;
    const layersB = storeB.getState().pageLayers[storeB.getState().activePageId].layers;

    assert.ok(layersA.some((l) => l.id === added.id));
    assert.equal(layersB.some((l) => l.id === added.id), false);

    // Undo / Redo
    storeA.getState().undo();
    assert.equal(
      storeA.getState().pageLayers[storeA.getState().activePageId].layers.some((l) => l.id === added.id),
      false,
    );
    storeA.getState().redo();
    assert.ok(
      storeA.getState().pageLayers[storeA.getState().activePageId].layers.some((l) => l.id === added.id),
    );

    // AI external turn change + one-click undo
    const activePageId = storeA.getState().activePageId;
    const before = storeA.getState().pageLayers[activePageId].layers;
    const aiLayer = createLayer('section', { id: 'ai_sec_1' });
    storeA.getState().applyExternalPageChange(activePageId, [aiLayer], before);
    assert.equal(storeA.getState().pageLayers[activePageId].layers[0].id, 'ai_sec_1');

    await storeA.getState().undoLastAiTurn();
    assert.ok(
      storeA.getState().pageLayers[activePageId].layers.some((l) => l.id === added.id),
    );
  });
});
