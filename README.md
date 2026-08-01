# DimAI 2.0

Local-first, branded AI assistant platform. **Qwen is only the base model.** Product behavior — memory, RAG, tools, agents, custom responses, auth, UI — is DimAI-owned code behind stable interfaces so you can later swap to Llama, Gemma, DeepSeek, Mistral, or your own fine-tune without rewriting the app.

## Why Ollama (default)

| | Ollama | llama.cpp |
|-|--------|-----------|
| Local DX | Best | Good |
| Model pulls / tags | Built-in | Manual GGUF |
| OpenAI-compatible HTTP | Yes | Yes (server) |
| Move to remote host | Change `LLM_BASE_URL` | Change `LLM_BASE_URL` |

**Default:** Ollama + `qwen3:8b`. A first-class **llama.cpp** adapter is included (`LLM_PROVIDER=llamacpp`). Hosted LLM APIs are intentionally unsupported.

## Monorepo

```
apps/api          Express + Clean Architecture
apps/web          Next.js + Tailwind chat UI
packages/shared   Types, Zod schemas, utils
packages/ai-core  LLM, memory, RAG, tools, custom response engine
config/           Custom responses, prompts, model catalog
supabase/         SQL migrations, RLS, pgvector, seed
fine-tuning/      LoRA / QLoRA prep
```

## Quick start

```bash
cp .env.example .env
ollama pull qwen3:8b
ollama pull nomic-embed-text
supabase start && supabase db reset
npm install
npm run dev
```

Open http://localhost:3000

## Custom response engine

Before any LLM call, DimAI matches the user message against `config/custom-responses/responses.json`:

- case-insensitive
- whitespace-normalized
- aliases
- regex
- fuzzy (Dice coefficient)

Matches return immediately (no model call). Admins can reload rules from `/admin`.

## License

Application code: see `LICENSE`.  
Qwen model weights remain under their upstream license — retain required notices (`NOTICE`).
