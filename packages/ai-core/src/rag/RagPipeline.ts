import type { DocumentChunk, DocumentRecord } from '@dimai/shared';
import type { IEmbeddingProvider } from '../interfaces/llm.js';
import type {
  IChunker,
  IDocumentIngestor,
  IngestDocumentInput,
  IRagPipeline,
  IVectorStore,
  RetrievalHit,
} from '../interfaces/rag.js';
import { randomUUID } from 'node:crypto';

export class RecursiveChunker implements IChunker {
  chunk(text: string, options?: { chunkSize?: number; overlap?: number }): string[] {
    const chunkSize = options?.chunkSize ?? 800;
    const overlap = options?.overlap ?? 120;
    const normalized = text.replace(/\r\n/g, '\n').trim();
    if (!normalized) return [];
    if (normalized.length <= chunkSize) return [normalized];

    const chunks: string[] = [];
    let start = 0;
    while (start < normalized.length) {
      let end = Math.min(start + chunkSize, normalized.length);
      if (end < normalized.length) {
        const slice = normalized.slice(start, end);
        const breakAt = Math.max(slice.lastIndexOf('\n\n'), slice.lastIndexOf('\n'), slice.lastIndexOf(' '));
        if (breakAt > chunkSize * 0.4) {
          end = start + breakAt;
        }
      }
      const piece = normalized.slice(start, end).trim();
      if (piece) chunks.push(piece);
      if (end >= normalized.length) break;
      start = Math.max(0, end - overlap);
    }
    return chunks;
  }
}

export interface MemoryVectorStoreOptions {
  dimensions: number;
}

/** In-memory vector store used when DB is unavailable; production uses pgvector repository. */
export class InMemoryVectorStore implements IVectorStore {
  private readonly chunks = new Map<string, DocumentChunk & { embedding: number[] }>();

  constructor(private readonly options: MemoryVectorStoreOptions) {}

  async upsertChunks(chunks: DocumentChunk[]): Promise<void> {
    for (const chunk of chunks) {
      if (!chunk.embedding || chunk.embedding.length !== this.options.dimensions) {
        throw new Error(`Chunk ${chunk.id} missing embedding of dimension ${this.options.dimensions}`);
      }
      this.chunks.set(chunk.id, chunk as DocumentChunk & { embedding: number[] });
    }
  }

  async similaritySearch(
    userId: string,
    embedding: number[],
    topK: number,
    minScore: number,
  ): Promise<RetrievalHit[]> {
    const scored: RetrievalHit[] = [];
    for (const chunk of this.chunks.values()) {
      if (chunk.userId !== userId) continue;
      const score = cosineSimilarity(embedding, chunk.embedding);
      if (score >= minScore) {
        scored.push({ chunk, score });
      }
    }
    return scored.sort((a, b) => b.score - a.score).slice(0, topK);
  }

  async deleteByDocument(documentId: string, userId: string): Promise<void> {
    for (const [id, chunk] of this.chunks) {
      if (chunk.documentId === documentId && chunk.userId === userId) {
        this.chunks.delete(id);
      }
    }
  }
}

export class DocumentIngestor implements IDocumentIngestor {
  constructor(
    private readonly chunker: IChunker,
    private readonly embeddings: IEmbeddingProvider,
    private readonly vectorStore: IVectorStore,
    private readonly options: { chunkSize: number; overlap: number; embeddingModel: string },
    private readonly persist?: (doc: DocumentRecord, chunks: DocumentChunk[]) => Promise<void>,
  ) {}

  async ingest(input: IngestDocumentInput): Promise<DocumentRecord> {
    const now = new Date().toISOString();
    const document: DocumentRecord = {
      id: randomUUID(),
      userId: input.userId,
      title: input.title,
      source: input.source,
      mimeType: input.mimeType,
      storagePath: input.storagePath,
      status: 'processing',
      chunkCount: 0,
      metadata: input.metadata ?? {},
      createdAt: now,
      updatedAt: now,
    };

    const pieces = this.chunker.chunk(input.content, {
      chunkSize: this.options.chunkSize,
      overlap: this.options.overlap,
    });

    const chunks: DocumentChunk[] = [];
    for (let i = 0; i < pieces.length; i += 1) {
      const content = pieces[i]!;
      const embedded = await this.embeddings.embed(content, this.options.embeddingModel);
      chunks.push({
        id: randomUUID(),
        documentId: document.id,
        userId: input.userId,
        chunkIndex: i,
        content,
        tokenCount: Math.ceil(content.length / 4),
        embedding: embedded.embedding,
        metadata: {},
      });
    }

    await this.vectorStore.upsertChunks(chunks);
    document.chunkCount = chunks.length;
    document.status = 'ready';
    document.updatedAt = new Date().toISOString();
    if (this.persist) await this.persist(document, chunks);
    return document;
  }
}

export class RagPipeline implements IRagPipeline {
  constructor(
    private readonly ingestor: IDocumentIngestor,
    private readonly embeddings: IEmbeddingProvider,
    private readonly vectorStore: IVectorStore,
    private readonly options: {
      topK: number;
      minScore: number;
      embeddingModel: string;
      maxContextTokens: number;
    },
  ) {}

  ingestText(input: IngestDocumentInput): Promise<DocumentRecord> {
    return this.ingestor.ingest(input);
  }

  async retrieve(userId: string, query: string, topK?: number): Promise<RetrievalHit[]> {
    const embedded = await this.embeddings.embed(query, this.options.embeddingModel);
    return this.vectorStore.similaritySearch(
      userId,
      embedded.embedding,
      topK ?? this.options.topK,
      this.options.minScore,
    );
  }

  buildContext(hits: RetrievalHit[], maxTokens: number): string {
    const parts: string[] = [];
    let used = 0;
    for (const hit of hits) {
      const block = `[score=${hit.score.toFixed(3)}] ${hit.chunk.content}`;
      const cost = Math.ceil(block.length / 4);
      if (used + cost > maxTokens) break;
      parts.push(block);
      used += cost;
    }
    return parts.join('\n\n');
  }
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i]!;
    const y = b[i]!;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
