import { Router } from 'express';
import multer from 'multer';
import { createDocumentSchema } from '@dimai/shared';
import type { AuthedRequest } from '../middleware/auth.js';
import { requireAuth } from '../middleware/auth.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

export function createRagRouter(): Router {
  const router = Router();
  router.use(requireAuth());

  router.post('/documents', upload.single('file'), async (req, res, next) => {
    try {
      const user = (req as AuthedRequest).user!;
      const meta = createDocumentSchema.parse({
        title: req.body?.title || req.file?.originalname || 'Untitled',
        source: req.body?.source || 'upload',
      });
      const content = req.file
        ? req.file.buffer.toString('utf8')
        : String(req.body?.content ?? '');
      if (!content.trim()) {
        res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'No content provided' } });
        return;
      }

      const { ragPipeline, supabaseAdmin, config } = (req as AuthedRequest).container;
      const storagePath = `${user.id}/${Date.now()}-${meta.title}`;
      const doc = await ragPipeline.ingestText({
        userId: user.id,
        title: meta.title,
        content,
        source: meta.source ?? 'upload',
        mimeType: req.file?.mimetype ?? 'text/plain',
        storagePath,
      });

      await supabaseAdmin.from('documents').upsert({
        id: doc.id,
        user_id: user.id,
        title: doc.title,
        source: doc.source,
        mime_type: doc.mimeType,
        storage_path: doc.storagePath,
        status: doc.status,
        chunk_count: doc.chunkCount,
        metadata: doc.metadata,
      });

      // Optionally store original file in Supabase Storage
      if (req.file && config.getString('SUPABASE_URL')) {
        await supabaseAdmin.storage.from('documents').upload(storagePath, req.file.buffer, {
          contentType: req.file.mimetype,
          upsert: true,
        });
      }

      res.status(201).json(doc);
    } catch (error) {
      next(error);
    }
  });

  router.get('/documents', async (req, res, next) => {
    try {
      const user = (req as AuthedRequest).user!;
      const { supabaseAdmin } = (req as AuthedRequest).container;
      const { data, error } = await supabaseAdmin
        .from('documents')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      res.json({ items: data ?? [] });
    } catch (error) {
      next(error);
    }
  });

  router.post('/search', async (req, res, next) => {
    try {
      const user = (req as AuthedRequest).user!;
      const query = String(req.body?.query ?? '').trim();
      if (!query) {
        res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'query required' } });
        return;
      }
      const { ragPipeline } = (req as AuthedRequest).container;
      const hits = await ragPipeline.retrieve(user.id, query);
      res.json({
        items: hits.map((h: { score: number; chunk: { id: string; documentId: string; content: string } }) => ({
          score: h.score,
          chunkId: h.chunk.id,
          documentId: h.chunk.documentId,
          content: h.chunk.content,
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
