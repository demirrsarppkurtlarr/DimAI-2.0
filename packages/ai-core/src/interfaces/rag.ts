import type { DocumentChunk, DocumentRecord } from '@dimai/shared';

export interface IngestDocumentInput {
  userId: string;
  title: string;
  content: string;
  source: string;
  mimeType: string;
  storagePath: string;
  metadata?: Record<string, unknown>;
}

export interface RetrievalHit {
  chunk: DocumentChunk;
  score: number;
}

export interface IDocumentIngestor {
  ingest(input: IngestDocumentInput): Promise<DocumentRecord>;
}

export interface IChunker {
  chunk(text: string, options?: { chunkSize?: number; overlap?: number }): string[];
}

export interface IVectorStore {
  upsertChunks(chunks: DocumentChunk[]): Promise<void>;
  similaritySearch(userId: string, embedding: number[], topK: number, minScore: number): Promise<RetrievalHit[]>;
  deleteByDocument(documentId: string, userId: string): Promise<void>;
}

export interface IRagPipeline {
  ingestText(input: IngestDocumentInput): Promise<DocumentRecord>;
  retrieve(userId: string, query: string, topK?: number): Promise<RetrievalHit[]>;
  buildContext(hits: RetrievalHit[], maxTokens: number): string;
}
