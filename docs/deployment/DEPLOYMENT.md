# Deployment

## Local development

1. Install [Node.js 20+](https://nodejs.org/), [Ollama](https://ollama.com/), and [Supabase CLI](https://supabase.com/docs/guides/cli).
2. Pull the base model (Qwen stays local — never a hosted LLM API):

```bash
ollama pull qwen3:8b
ollama pull nomic-embed-text
```

3. Copy env and start Supabase:

```bash
cp .env.example .env
supabase start
# paste anon/service keys from `supabase status` into .env
supabase db reset   # applies migrations + seed
```

4. Install and run:

```bash
npm install
npm run dev
```

- Web: http://localhost:3000  
- API: http://localhost:4000/health  

## Docker

```bash
docker compose up -d --build
```

The API reaches Ollama on the host via `host.docker.internal`.

## Render

1. Push this repo to GitHub.
2. Create a Blueprint from `render.yaml`.
3. Set secrets: `SUPABASE_*`, `LLM_BASE_URL` (your GPU/Ollama host), `CORS_ORIGINS`.
4. Bind services to `0.0.0.0:$PORT` (already configured).
5. Remember: Render disks are ephemeral — keep uploads in Supabase Storage.

## Promoting local → server

Change only configuration:

- `LLM_BASE_URL` → remote Ollama / llama.cpp host
- `SUPABASE_URL` → hosted Supabase
- `CORS_ORIGINS` / public URLs

No application rewrite required — providers are behind `ILLMProvider`.

## Security notes

- Never commit `.env` or model weight caches (`models--*`, `*.gguf`, `*.safetensors`).
- Rotate any GitHub tokens that were pasted into chat or tickets.
- Keep Qwen license notices with redistributed weights.
