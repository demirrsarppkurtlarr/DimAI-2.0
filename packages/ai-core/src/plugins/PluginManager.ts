import { readdir } from 'node:fs/promises';
import path from 'node:path';
import type { IPluginManager, ITool, IToolRegistry } from '../interfaces/agents.js';

/**
 * Plugin manager loads tool modules that default-export an ITool factory or instance.
 * Plugins are DimAI-owned extensions — never model-vendor SDKs.
 */
export class PluginManager implements IPluginManager {
  private readonly loaded: string[] = [];

  constructor(private readonly registry: IToolRegistry) {}

  async loadFromDirectory(dir: string): Promise<number> {
    let entries: string[] = [];
    try {
      entries = await readdir(dir);
    } catch {
      return 0;
    }

    let count = 0;
    for (const entry of entries) {
      if (!entry.endsWith('.js') && !entry.endsWith('.mjs') && !entry.endsWith('.ts')) continue;
      const full = path.join(dir, entry);
      const mod = (await import(pathToFileUrl(full))) as {
        default?: ITool | (() => ITool);
        tool?: ITool;
      };
      const candidate = mod.tool ?? mod.default;
      const tool = typeof candidate === 'function' ? candidate() : candidate;
      if (tool && typeof tool === 'object' && 'name' in tool && 'execute' in tool) {
        this.registerTool(tool);
        this.loaded.push(tool.name);
        count += 1;
      }
    }
    return count;
  }

  registerTool(tool: ITool): void {
    if (!this.registry.get(tool.name)) {
      this.registry.register(tool);
    }
  }

  listPlugins(): string[] {
    return [...this.loaded];
  }
}

function pathToFileUrl(filePath: string): string {
  const resolved = path.resolve(filePath);
  const normalized = resolved.replace(/\\/g, '/');
  return normalized.startsWith('/') ? `file://${normalized}` : `file:///${normalized}`;
}
