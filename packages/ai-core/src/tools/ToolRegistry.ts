import type { ITool, IToolRegistry, ToolContext, ToolResult } from '../interfaces/agents.js';

export class ToolRegistry implements IToolRegistry {
  private readonly tools = new Map<string, ITool>();

  register(tool: ITool): void {
    if (this.tools.has(tool.name)) {
      throw new Error(`Tool already registered: ${tool.name}`);
    }
    this.tools.set(tool.name, tool);
  }

  get(name: string): ITool | undefined {
    return this.tools.get(name);
  }

  list(): ITool[] {
    return [...this.tools.values()];
  }

  async execute(name: string, args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
    const tool = this.tools.get(name);
    if (!tool) {
      return { ok: false, output: '', error: `Unknown tool: ${name}` };
    }
    try {
      return await tool.execute(args, ctx);
    } catch (error) {
      return {
        ok: false,
        output: '',
        error: error instanceof Error ? error.message : 'Tool execution failed',
      };
    }
  }
}

export class CalculatorTool implements ITool {
  readonly name = 'calculator';
  readonly description = 'Evaluate a basic arithmetic expression safely';
  readonly parametersSchema = {
    type: 'object',
    properties: {
      expression: { type: 'string', description: 'Arithmetic expression, e.g. (2+3)*4' },
    },
    required: ['expression'],
  };

  async execute(args: Record<string, unknown>): Promise<ToolResult> {
    const expression = String(args.expression ?? '');
    if (!/^[\d\s+\-*/().,%^]+$/.test(expression)) {
      return { ok: false, output: '', error: 'Expression contains invalid characters' };
    }
    try {
      const normalized = expression.replace(/\^/g, '**').replace(/%/g, '/100');
      // eslint-disable-next-line no-new-func
      const value = Function(`"use strict"; return (${normalized});`)() as unknown;
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return { ok: false, output: '', error: 'Expression did not evaluate to a finite number' };
      }
      return { ok: true, output: String(value), data: { value } };
    } catch (error) {
      return {
        ok: false,
        output: '',
        error: error instanceof Error ? error.message : 'Evaluation failed',
      };
    }
  }
}

export class WeatherTool implements ITool {
  readonly name = 'weather';
  readonly description = 'Get a simple weather summary for a city (local stub using Open-Meteo geocoding)';
  readonly parametersSchema = {
    type: 'object',
    properties: {
      city: { type: 'string' },
    },
    required: ['city'],
  };

  async execute(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
    const city = String(args.city ?? '').trim();
    if (!city) return { ok: false, output: '', error: 'city is required' };

    const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`;
    const geoRes = await fetch(geoUrl, { signal: ctx.signal });
    if (!geoRes.ok) return { ok: false, output: '', error: 'Geocoding failed' };
    const geo = (await geoRes.json()) as {
      results?: Array<{ latitude: number; longitude: number; name: string; country?: string }>;
    };
    const place = geo.results?.[0];
    if (!place) return { ok: false, output: '', error: `City not found: ${city}` };

    const weatherUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
      `&current=temperature_2m,weather_code,wind_speed_10m`;
    const weatherRes = await fetch(weatherUrl, { signal: ctx.signal });
    if (!weatherRes.ok) return { ok: false, output: '', error: 'Weather lookup failed' };
    const weather = (await weatherRes.json()) as {
      current?: { temperature_2m?: number; wind_speed_10m?: number; weather_code?: number };
    };
    const current = weather.current;
    const output =
      `Weather in ${place.name}${place.country ? `, ${place.country}` : ''}: ` +
      `${current?.temperature_2m ?? '?'}°C, wind ${current?.wind_speed_10m ?? '?'} km/h ` +
      `(code ${current?.weather_code ?? '?'}).`;
    return { ok: true, output, data: { place, current } };
  }
}

export class FilesystemTool implements ITool {
  readonly name = 'filesystem';
  readonly description = 'Read a text file from an allowlisted uploads directory';
  readonly parametersSchema = {
    type: 'object',
    properties: {
      relativePath: { type: 'string' },
    },
    required: ['relativePath'],
  };

  constructor(private readonly rootDir: string) {}

  async execute(args: Record<string, unknown>): Promise<ToolResult> {
    const { readFile } = await import('node:fs/promises');
    const path = await import('node:path');
    const relativePath = String(args.relativePath ?? '');
    const resolved = path.resolve(this.rootDir, relativePath);
    if (!resolved.startsWith(path.resolve(this.rootDir))) {
      return { ok: false, output: '', error: 'Path escapes allowlisted root' };
    }
    try {
      const content = await readFile(resolved, 'utf8');
      return { ok: true, output: content.slice(0, 50_000), data: { bytes: content.length } };
    } catch (error) {
      return {
        ok: false,
        output: '',
        error: error instanceof Error ? error.message : 'Read failed',
      };
    }
  }
}

export class WebSearchTool implements ITool {
  readonly name = 'web_search';
  readonly description = 'Search the public web via DuckDuckGo Instant Answer API';
  readonly parametersSchema = {
    type: 'object',
    properties: {
      query: { type: 'string' },
    },
    required: ['query'],
  };

  async execute(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
    const query = String(args.query ?? '').trim();
    if (!query) return { ok: false, output: '', error: 'query is required' };
    const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
    const res = await fetch(url, { signal: ctx.signal });
    if (!res.ok) return { ok: false, output: '', error: `Search failed: ${res.status}` };
    const body = (await res.json()) as {
      AbstractText?: string;
      Heading?: string;
      AbstractURL?: string;
      RelatedTopics?: Array<{ Text?: string }>;
    };
    const related = (body.RelatedTopics ?? [])
      .map((t) => t.Text)
      .filter(Boolean)
      .slice(0, 5);
    const output = [
      body.Heading ? `Heading: ${body.Heading}` : null,
      body.AbstractText ? `Summary: ${body.AbstractText}` : null,
      body.AbstractURL ? `URL: ${body.AbstractURL}` : null,
      related.length ? `Related:\n- ${related.join('\n- ')}` : 'No abstract available.',
    ]
      .filter(Boolean)
      .join('\n');
    return { ok: true, output, data: body };
  }
}

export class CodeExecutionTool implements ITool {
  readonly name = 'code_execution';
  readonly description = 'Execute a tightly sandboxed JavaScript expression and return the result';
  readonly parametersSchema = {
    type: 'object',
    properties: {
      code: { type: 'string', description: 'JavaScript expression (no imports, no IO)' },
    },
    required: ['code'],
  };

  async execute(args: Record<string, unknown>): Promise<ToolResult> {
    const code = String(args.code ?? '');
    if (code.length > 4000) return { ok: false, output: '', error: 'Code too long' };
    if (/(import|require|process|fs|child_process|fetch|XMLHttpRequest|eval)/i.test(code)) {
      return { ok: false, output: '', error: 'Disallowed token in code' };
    }
    try {
      // eslint-disable-next-line no-new-func
      const result = Function(`"use strict"; return (${code});`)() as unknown;
      return { ok: true, output: String(result), data: { result } };
    } catch (error) {
      return {
        ok: false,
        output: '',
        error: error instanceof Error ? error.message : 'Execution failed',
      };
    }
  }
}

export class DatabaseQueryTool implements ITool {
  readonly name = 'database_query';
  readonly description = 'Run a read-only SQL query through an injected executor';
  readonly parametersSchema = {
    type: 'object',
    properties: {
      sql: { type: 'string' },
    },
    required: ['sql'],
  };

  constructor(private readonly executor: (sql: string, userId: string) => Promise<unknown>) {}

  async execute(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
    const sql = String(args.sql ?? '').trim();
    if (!sql) return { ok: false, output: '', error: 'sql is required' };
    if (!/^\s*select\b/i.test(sql)) {
      return { ok: false, output: '', error: 'Only SELECT statements are allowed' };
    }
    if (/\b(insert|update|delete|drop|alter|truncate|grant|revoke)\b/i.test(sql)) {
      return { ok: false, output: '', error: 'Mutating SQL is forbidden' };
    }
    try {
      const rows = await this.executor(sql, ctx.userId);
      return { ok: true, output: JSON.stringify(rows, null, 2), data: rows };
    } catch (error) {
      return {
        ok: false,
        output: '',
        error: error instanceof Error ? error.message : 'Query failed',
      };
    }
  }
}

export class ImageGenerationTool implements ITool {
  readonly name = 'image_generation';
  readonly description = 'Placeholder local image generation hook (extend with SD/ComfyUI later)';
  readonly parametersSchema = {
    type: 'object',
    properties: {
      prompt: { type: 'string' },
    },
    required: ['prompt'],
  };

  async execute(args: Record<string, unknown>): Promise<ToolResult> {
    const prompt = String(args.prompt ?? '').trim();
    if (!prompt) return { ok: false, output: '', error: 'prompt is required' };
    return {
      ok: true,
      output:
        'Local image generation is wired as a tool stub. Connect Stable Diffusion / ComfyUI under Infrastructure to enable rendering.',
      data: { prompt, status: 'not_configured' },
    };
  }
}
