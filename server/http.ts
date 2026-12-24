import type { IncomingMessage, ServerResponse } from 'node:http';
import { normalizeText } from '../shared/products.ts';
import type { ErrorResponse } from '../shared/types.ts';

const MAX_BODY_BYTES = 1024 * 1024;
// More than any real list of products, to bound the work of one request.
const MAX_IDS = 10_000;

// An error that is sent to the client with its status code and message.
export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

// Reads a JSON request body. Returns undefined when the body is empty.
export async function readJson(body: AsyncIterable<Uint8Array | string>): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of body) {
    const buffer = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_BODY_BYTES) {
      throw new HttpError(413, 'Request body too large');
    }
    chunks.push(buffer);
  }

  const text = Buffer.concat(chunks).toString('utf8');
  if (text.trim() === '') {
    return undefined;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new HttpError(400, 'Invalid JSON body');
  }
}

// Checks that a request body is a JSON object, to read its fields.
export function readObject(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new HttpError(400, 'Expected a JSON object');
  }
  return body as Record<string, unknown>;
}

export function readString(body: Record<string, unknown>, key: string): string {
  const value = body[key];
  if (typeof value !== 'string') {
    throw new HttpError(400, `Missing or invalid field: ${key}`);
  }
  return value;
}

// Reads a text field, trimmed.
export function readText(body: Record<string, unknown>, key: string, maxLength: number, allowEmpty = false): string {
  const text = normalizeText(readString(body, key), maxLength, allowEmpty);
  if (text === null) {
    throw new HttpError(400, `Invalid ${key}`);
  }
  return text;
}

export function isId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

// Reads a list of ids, without duplicates. Returns undefined when the field is
// missing.
export function readIds(body: Record<string, unknown>, key: string): number[] | undefined {
  const value = body[key];
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value) || value.length > MAX_IDS || !value.every(isId)) {
    throw new HttpError(400, `Missing or invalid field: ${key}`);
  }
  return [...new Set(value)];
}

// Reads the :id of a path; `notFound` is the message of the 404 for an id that
// cannot exist.
export function readId(params: Record<string, string>, notFound: string): number {
  const id = Number(params['id']);
  if (!isId(id)) {
    throw new HttpError(404, notFound);
  }
  return id;
}

export function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(payload);
}

export function sendError(
  res: ServerResponse,
  status: number,
  message: string,
  headers: Record<string, string> = {},
): void {
  const body: ErrorResponse = { error: message };
  sendJson(res, status, body, headers);
}

// True when the request carries a non-empty body.
export function hasBody(req: IncomingMessage): boolean {
  const length = req.headers['content-length'];
  return (length !== undefined && length !== '0') || req.headers['transfer-encoding'] !== undefined;
}

export function isJsonRequest(req: IncomingMessage): boolean {
  const mediaType = (req.headers['content-type'] ?? '').split(';')[0]?.trim().toLowerCase();
  return mediaType === 'application/json';
}
