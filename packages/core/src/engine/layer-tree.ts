import type { Layer, YcodeProjectData } from '../types/schema';
import type { YcodeBlockDefinition } from '../types/plugin';

let idCounter = 0;

export function generateId(prefix = 'lyr'): string {
  idCounter = (idCounter + 1) % 100000;
  const rand = Math.random().toString(36).slice(2, 8);
  const time = Date.now().toString(36);
  return `${prefix}_${time}_${idCounter}_${rand}`;
}

export function cloneLayerTree(layers: Layer[]): Layer[] {
  return structuredClone(layers);
}

export function createLayer(name: string, overrides: Partial<Layer> = {}): Layer {
  return {
    id: overrides.id ?? generateId('lyr'),
    name,
    classes: overrides.classes ?? '',
    open: overrides.open ?? true,
    ...overrides,
  };
}

export function createBlockLayer(
  blockDef: YcodeBlockDefinition,
  propsOverride?: Record<string, unknown>,
  overrides: Partial<Layer> = {},
): Layer {
  const defaultProps: Record<string, unknown> = { ...(blockDef.defaultProps ?? {}) };
  if (blockDef.propsSchema) {
    for (const [key, field] of Object.entries(blockDef.propsSchema)) {
      if (defaultProps[key] === undefined && field.defaultValue !== undefined) {
        defaultProps[key] = field.defaultValue;
      }
    }
  }

  return createLayer('div', {
    customName: blockDef.label,
    classes: blockDef.defaultClasses ?? '',
    blockType: blockDef.type,
    blockProps: { ...defaultProps, ...(propsOverride ?? {}) },
    ...overrides,
  });
}

export function createStarterPageLayers(): Layer[] {
  return [
    createLayer('body', {
      id: 'body',
      customName: 'Body',
      classes: 'min-h-screen bg-white text-slate-900 antialiased',
      children: [
        createLayer('section', {
          customName: 'Hero Section',
          classes: 'mx-auto max-w-5xl px-6 py-20 text-center',
          children: [
            createLayer('heading', {
              customName: 'Hero Title',
              classes: 'text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl',
              settings: { tag: 'h1' },
              variables: {
                text: {
                  type: 'dynamic_text',
                  data: { content: 'Build visually inside any app' },
                },
              },
            }),
            createLayer('text', {
              customName: 'Hero Subtitle',
              classes: 'mx-auto mt-4 max-w-2xl text-lg text-slate-600',
              settings: { tag: 'p' },
              variables: {
                text: {
                  type: 'dynamic_text',
                  data: { content: 'Edit layers, styles, and custom React blocks — or ask the AI Agent to design for you.' },
                },
              },
            }),
            createLayer('div', {
              customName: 'CTA Row',
              classes: 'mt-8 flex items-center justify-center gap-4',
              children: [
                createLayer('button', {
                  customName: 'Primary Button',
                  classes: 'rounded-lg bg-slate-900 px-6 py-3 text-sm font-semibold text-white hover:bg-slate-800 transition',
                  variables: {
                    text: {
                      type: 'dynamic_text',
                      data: { content: 'Get Started' },
                    },
                  },
                }),
              ],
            }),
          ],
        }),
      ],
    }),
  ];
}

export function createErrorPageLayers(
  code: 401 | 404 | 500,
  heading: string,
  description: string,
): Layer[] {
  return [
    createLayer('body', {
      id: 'body',
      customName: 'Body',
      classes: 'min-h-screen bg-white text-slate-900 antialiased',
      children: [
        createLayer('section', {
          customName: `Error ${code} Section`,
          classes: 'mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center px-6 py-16 text-center',
          children: [
            createLayer('heading', {
              customName: 'Error Code',
              classes: 'text-5xl font-bold tracking-tight text-slate-900',
              settings: { tag: 'h1' },
              variables: {
                text: { type: 'dynamic_text', data: { content: String(code) } },
              },
            }),
            createLayer('heading', {
              customName: 'Error Title',
              classes: 'mt-4 text-xl font-semibold text-slate-800',
              settings: { tag: 'h2' },
              variables: {
                text: { type: 'dynamic_text', data: { content: heading } },
              },
            }),
            createLayer('text', {
              customName: 'Error Message',
              classes: 'mt-2 text-sm text-slate-600',
              settings: { tag: 'p' },
              variables: {
                text: { type: 'dynamic_text', data: { content: description } },
              },
            }),
          ],
        }),
      ],
    }),
  ];
}

export function createStarterProjectData(): YcodeProjectData {
  const now = new Date().toISOString();
  const homePageId = 'page_home';
  const starterLayers = createStarterPageLayers();

  const errorSpecs: Array<{
    code: 401 | 404 | 500;
    name: string;
    heading: string;
    description: string;
  }> = [
    {
      code: 404,
      name: '404 - Page not found',
      heading: 'Page not found',
      description: "The page you are looking for doesn't exist or has been moved.",
    },
    {
      code: 500,
      name: '500 - Server error',
      heading: 'Server error',
      description: 'An unexpected error occurred. Please try again later.',
    },
  ];

  const pageLayers: YcodeProjectData['pageLayers'] = {
    [homePageId]: {
      id: `pl_${homePageId}_draft`,
      page_id: homePageId,
      layers: starterLayers,
      is_published: false,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    },
  };
  const publishedPageLayers: YcodeProjectData['publishedPageLayers'] = {
    [homePageId]: {
      id: `pl_${homePageId}_pub`,
      page_id: homePageId,
      layers: cloneLayerTree(starterLayers),
      is_published: true,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    },
  };

  const pages: YcodeProjectData['pages'] = [
    {
      id: homePageId,
      slug: '/',
      name: 'Home',
      page_folder_id: null,
      order: 0,
      depth: 0,
      is_index: true,
      is_dynamic: false,
      error_page: null,
      settings: {
        seo: {
          title: 'Home',
          description: 'Built with Ycode SDK',
        },
      },
      is_published: true,
      is_publishable: true,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    },
  ];

  for (const spec of errorSpecs) {
    const id = `page_error_${spec.code}`;
    const errLayers = createErrorPageLayers(spec.code, spec.heading, spec.description);
    pages.push({
      id,
      slug: '',
      name: spec.name,
      page_folder_id: null,
      order: 0,
      depth: 0,
      is_index: false,
      is_dynamic: false,
      error_page: spec.code,
      settings: {
        seo: {
          title: `Error ${spec.code} - ${spec.heading}`,
          description: spec.description,
          noindex: true,
        },
      },
      is_published: true,
      is_publishable: true,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });
    pageLayers[id] = {
      id: `pl_${id}_draft`,
      page_id: id,
      layers: errLayers,
      is_published: false,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
    publishedPageLayers[id] = {
      id: `pl_${id}_pub`,
      page_id: id,
      layers: cloneLayerTree(errLayers),
      is_published: true,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
  }

  return {
    pages,
    pageLayers,
    publishedPageLayers,
    components: [],
    layerStyles: [],
    colorVariables: [],
    settings: {},
  };
}

export function getLayerClassesString(layer: Layer): string {
  if (Array.isArray(layer.classes)) {
    return layer.classes.filter(Boolean).join(' ');
  }
  return layer.classes ?? '';
}

export function getLayerText(layer: Layer): string {
  const textVar = layer.variables?.text;
  if (textVar && typeof textVar === 'object' && 'data' in textVar) {
    const content = (textVar.data as { content?: unknown })?.content;
    if (typeof content === 'string') return content;
  }
  return '';
}

export function setLayerText(layer: Layer, text: string): Layer {
  return {
    ...layer,
    variables: {
      ...(layer.variables ?? {}),
      text: {
        type: 'dynamic_text',
        data: { content: text },
      },
    },
  };
}

export function findLayerById(layers: Layer[], id: string): Layer | null {
  for (const layer of layers) {
    if (layer.id === id) return layer;
    if (layer.children?.length) {
      const found = findLayerById(layer.children, id);
      if (found) return found;
    }
  }
  return null;
}

export function findParentAndIndex(
  layers: Layer[],
  id: string,
  parentId: string | null = null,
): { parentId: string | null; index: number; siblings: Layer[] } | null {
  for (let i = 0; i < layers.length; i++) {
    if (layers[i].id === id) {
      return { parentId, index: i, siblings: layers };
    }
    const children = layers[i].children;
    if (children?.length) {
      const found = findParentAndIndex(children, id, layers[i].id);
      if (found) return found;
    }
  }
  return null;
}

export function updateLayerById(
  layers: Layer[],
  id: string,
  updater: (layer: Layer) => Layer,
): Layer[] {
  let changed = false;
  const next = layers.map((layer) => {
    if (layer.id === id) {
      changed = true;
      return updater(layer);
    }
    if (layer.children?.length) {
      const nextChildren = updateLayerById(layer.children, id, updater);
      if (nextChildren !== layer.children) {
        changed = true;
        return { ...layer, children: nextChildren };
      }
    }
    return layer;
  });
  return changed ? next : layers;
}

export function insertLayer(
  layers: Layer[],
  parentId: string | null,
  newLayer: Layer,
  index?: number,
): Layer[] {
  if (parentId === null) {
    const next = [...layers];
    const insertAt = index === undefined ? next.length : Math.max(0, Math.min(index, next.length));
    next.splice(insertAt, 0, newLayer);
    return next;
  }

  let inserted = false;
  const mapTree = (nodes: Layer[]): Layer[] =>
    nodes.map((node) => {
      if (node.id === parentId) {
        inserted = true;
        const children = [...(node.children ?? [])];
        const insertAt = index === undefined ? children.length : Math.max(0, Math.min(index, children.length));
        children.splice(insertAt, 0, newLayer);
        return { ...node, open: true, children };
      }
      if (node.children?.length) {
        const nextChildren = mapTree(node.children);
        if (nextChildren !== node.children) {
          return { ...node, children: nextChildren };
        }
      }
      return node;
    });

  const result = mapTree(layers);
  if (!inserted) {
    // Fallback: append into body if present, otherwise root
    const body = layers.find((l) => l.name === 'body' || l.id === 'body');
    if (body) {
      return insertLayer(layers, body.id, newLayer, index);
    }
    return [...layers, newLayer];
  }
  return result;
}

export function removeLayerById(layers: Layer[], id: string): Layer[] {
  let changed = false;
  const next: Layer[] = [];
  for (const layer of layers) {
    if (layer.id === id) {
      changed = true;
      continue;
    }
    if (layer.children?.length) {
      const nextChildren = removeLayerById(layer.children, id);
      if (nextChildren !== layer.children) {
        changed = true;
        next.push({ ...layer, children: nextChildren });
        continue;
      }
    }
    next.push(layer);
  }
  return changed ? next : layers;
}

function cloneWithFreshIds(layer: Layer): Layer {
  return {
    ...structuredClone(layer),
    id: generateId('lyr'),
    children: layer.children?.map(cloneWithFreshIds),
  };
}

export function duplicateLayerById(layers: Layer[], id: string): { layers: Layer[]; duplicatedId: string | null } {
  const location = findParentAndIndex(layers, id);
  if (!location) return { layers, duplicatedId: null };
  const original = location.siblings[location.index];
  if (!original || original.name === 'body') {
    return { layers, duplicatedId: null };
  }
  const clone = cloneWithFreshIds(original);
  if (clone.customName) {
    clone.customName = `${clone.customName} Copy`;
  }
  const next = insertLayer(layers, location.parentId, clone, location.index + 1);
  return { layers: next, duplicatedId: clone.id };
}

export function moveLayer(
  layers: Layer[],
  layerId: string,
  targetParentId: string | null,
  targetIndex?: number,
): Layer[] {
  const target = findLayerById(layers, layerId);
  if (!target) return layers;
  if (targetParentId === layerId) return layers;
  // Prevent moving an ancestor into its own descendant
  if (targetParentId && findLayerById(target.children ?? [], targetParentId)) {
    return layers;
  }

  const without = removeLayerById(layers, layerId);
  return insertLayer(without, targetParentId, target, targetIndex);
}

export function flattenLayers(layers: Layer[]): Layer[] {
  const out: Layer[] = [];
  const walk = (nodes: Layer[]) => {
    for (const node of nodes) {
      out.push(node);
      if (node.children?.length) {
        walk(node.children);
      }
    }
  };
  walk(layers);
  return out;
}

/**
 * Extract all unique Tailwind utility class tokens from a layer tree.
 * Used by server-side CSS compilers (`compilePageCss`) to emit minimal per-page CSS.
 */
export function collectTailwindCandidates(layers: Layer[]): string[] {
  const candidates = new Set<string>();
  const addClasses = (cls: string | string[] | undefined) => {
    const str = Array.isArray(cls) ? cls.join(' ') : cls;
    if (!str) return;
    for (const token of str.split(/\s+/)) {
      const trimmed = token.trim();
      if (trimmed) candidates.add(trimmed);
    }
  };

  for (const layer of flattenLayers(layers)) {
    addClasses(layer.classes);
    if (layer.styleOverrides?.classes) {
      addClasses(layer.styleOverrides.classes);
    }
  }

  return Array.from(candidates);
}
