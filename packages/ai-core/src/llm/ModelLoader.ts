import { readFile } from 'node:fs/promises';
import type { LlmProviderId } from '@dimai/shared';
import type { IModelLoader, ModelCatalogEntry } from '../interfaces/llm.js';
import type { ILLMProvider } from '../interfaces/llm.js';

export interface ModelCatalogFile {
  defaultProvider: LlmProviderId;
  providers: Record<string, unknown>;
  catalog: ModelCatalogEntry[];
  embeddings: {
    defaultModel: string;
    dimensions: number;
    provider: string;
  };
}

export class ModelLoader implements IModelLoader {
  private catalog: ModelCatalogFile | null = null;

  constructor(
    private readonly catalogPath: string,
    private readonly providers: Map<LlmProviderId, ILLMProvider>,
  ) {}

  async load(): Promise<void> {
    const raw = await readFile(this.catalogPath, 'utf8');
    this.catalog = JSON.parse(raw) as ModelCatalogFile;
  }

  resolveModelId(logicalModelId: string, provider: LlmProviderId): string {
    const entry = this.requireCatalog().catalog.find((m) => m.id === logicalModelId);
    if (!entry) {
      // Allow passthrough of native provider model ids (e.g. qwen3:8b)
      return logicalModelId;
    }
    return entry.providerModelIds[provider] ?? logicalModelId;
  }

  getContextWindow(logicalModelId: string): number {
    const entry = this.requireCatalog().catalog.find((m) => m.id === logicalModelId);
    return entry?.contextWindow ?? 8192;
  }

  getLicenseNotice(logicalModelId: string): string {
    const entry = this.requireCatalog().catalog.find((m) => m.id === logicalModelId);
    return entry?.licenseNotice ?? 'Respect the upstream model license and retain required notices.';
  }

  listCatalog(): ModelCatalogEntry[] {
    return [...this.requireCatalog().catalog];
  }

  async health(provider: LlmProviderId): Promise<boolean> {
    const impl = this.providers.get(provider);
    if (!impl) return false;
    return impl.health();
  }

  private requireCatalog(): ModelCatalogFile {
    if (!this.catalog) {
      throw new Error('Model catalog not loaded. Call ModelLoader.load() first.');
    }
    return this.catalog;
  }
}
