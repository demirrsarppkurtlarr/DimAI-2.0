# DimAI Architecture

## Product identity

**DimAI** is a branded AI assistant platform. Qwen is the **base local model only**.
All product behavior (memory, RAG, tools, agents, custom responses, UI, auth, analytics)
is DimAI-owned code behind stable interfaces so the base model can be swapped later
(Llama, Gemma, DeepSeek, Mistral, or a DimAI fine-tune) without rewriting the product.

## Local inference choice: Ollama (primary) + llama.cpp (adapter)

| Criterion | Ollama | llama.cpp server |
|-----------|--------|------------------|
| Local DX | Excellent | Good |
| Model management | Built-in pull/tags | Manual GGUF files |
| OpenAI-compatible HTTP | Yes | Yes (server mode) |
| Qwen support | Native (`qwen3`, `qwen2.5`, …) | Excellent via GGUF |
| Move to remote server | Change `LLM_BASE_URL` | Change `LLM_BASE_URL` |
| Ops complexity | Lowest | Higher |

**Decision:** default provider is **Ollama**. A first-class **llama.cpp** provider adapter
is included so you can point at a llama.cpp OpenAI-compatible server or convert HF
weights to GGUF later. Application code never imports Ollama or llama.cpp types —
only `ILLMProvider`.

Hosted LLM APIs (OpenAI, Gemini, Claude, Grok, or any remote inference SaaS) are
**forbidden** by design and not implemented.

## Clean Architecture layers

```
Presentation  → HTTP/WS controllers, validators, Next.js UI
Application   → Use-cases, DTOs, orchestration services
Domain        → Entities, value objects, repository ports, domain errors
Infrastructure→ Supabase, storage, cache, logging, DI wiring
LLM           → Provider adapters (Ollama, llama.cpp), model loader
Memory        → Short/long-term, profile, preference, knowledge, compression
Agents        → Planning, tool loops, multi-step reasoning
Tools         → Generic tool registry + concrete tools
Security      → AuthZ, RLS-aligned checks, safety filters
Configuration → Typed env + JSON configs (custom responses, prompts, models)
```

Dependency rule: outer layers depend inward. Domain has **zero** framework imports.

## Monorepo layout

```
apps/api          Express + TypeScript API (Clean Architecture)
apps/web          Next.js + React + Tailwind UI
packages/shared   Shared types, Zod schemas, constants
packages/ai-core  LLM, memory, RAG, agents, tools, custom response engine
config/           Runtime JSON configs (custom responses, prompts, models)
supabase/         SQL migrations, seeds, RLS, pgvector
fine-tuning/      LoRA/QLoRA prep (configs, dataset scripts)
docs/             Architecture & deployment
docker/           Container helpers
scripts/          Ops scripts
```

## Request path (chat)

1. Auth middleware (Supabase JWT) → role check
2. Custom Response Engine (exact / alias / regex / fuzzy) — **short-circuit if match**
3. Safety Manager
4. Session + Conversation Manager
5. Memory Manager (short-term + retrieved long-term)
6. RAG retrieval (optional)
7. Prompt + Context Builder
8. Planning / Reasoning Pipeline (optional tools)
9. Streaming Engine → Response Generator
10. Persist messages + analytics

## Model abstraction

```ts
ILLMProvider.complete() / .stream() / .embed()
IModelLoader.load() / .health()
IPromptBuilder.build()
```

Qwen is configured via env (`LLM_MODEL=qwen3:8b`), never hard-coded in domain logic.

## License note

Qwen model weights and names remain subject to the Alibaba Qwen license / Apache-2.0
terms applicable to the specific model revision you run. DimAI application code is
separate. Do not strip required notices from model cards or redistributed weights.

## Phase plan

1. Scaffold + config + interfaces + custom response engine
2. AI core implementations (LLM, memory, RAG, tools, pipelines)
3. Supabase SQL + Auth + repositories
4. API use-cases + HTTP surface
5. Next.js product UI
6. Docker / Render / deployment docs + GitHub publish
