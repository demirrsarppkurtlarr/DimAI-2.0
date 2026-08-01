-- DimAI seed data (safe for local / staging). Do not run blindly in production.

INSERT INTO public.custom_response_rules (id, enabled, priority, match_type, patterns, response)
VALUES
  ('kk22', TRUE, 100, 'alias', ARRAY['kk22', 'kk 22', 'kk-22'], 'Facebook olan Kaan!!!'),
  ('cnrbsk11', TRUE, 100, 'alias', ARRAY['cnrbsk11', 'cnr bsk 11'], 'Çınar Baskın!'),
  ('efito', TRUE, 100, 'alias', ARRAY['efito'], 'Efe Alsancak!!!'),
  ('kettle', TRUE, 100, 'alias', ARRAY['kettle'], 'Göksel Derin SUyolcu hahaha!!'),
  ('saral', TRUE, 100, 'alias', ARRAY['saral'], 'Ali Abiiii!!!'),
  ('kronik', TRUE, 100, 'alias', ARRAY['kronik'], 'w1 kronik void'),
  ('angel', TRUE, 100, 'alias', ARRAY['angel'], 'triple whopper'),
  ('dimai-identity', TRUE, 50, 'regex', ARRAY['(?i)^\s*(who\s+are\s+you|sen\s+kimsin)\s*\??\s*$'], 'Ben DimAI — yerel çalışan, markanıza özel yapay zeka asistanınızım.')
ON CONFLICT (id) DO UPDATE SET
  enabled = EXCLUDED.enabled,
  priority = EXCLUDED.priority,
  match_type = EXCLUDED.match_type,
  patterns = EXCLUDED.patterns,
  response = EXCLUDED.response,
  updated_at = NOW();
