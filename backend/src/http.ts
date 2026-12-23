import { ErrorRequestHandler, Request } from 'express';
import { z } from 'zod';

export class HttpError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}
export const notFound = () => new HttpError(404, 'not_found', 'Introuvable.');
export const forbidden = () =>
  new HttpError(403, 'forbidden', 'Seul le parent responsable peut faire cela.');

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  const issue = r.error.issues[0];
  const custom = issue && (issue.code === 'custom' || issue.message.endsWith('.'));
  throw new HttpError(400, 'invalid', custom ? issue.message : 'Certaines informations sont manquantes ou incorrectes.');
}

export function idParam(req: Request, name = 'id'): string {
  const r = z.uuid().safeParse(req.params[name]);
  if (!r.success) throw notFound();
  return r.data;
}

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.code, message: err.message });
    return;
  }
  if (typeof err?.status === 'number' && err.status >= 400 && err.status < 500) {
    res.status(err.status).json({ error: 'invalid', message: 'Demande illisible.' });
    return;
  }
  console.error(`${req.method} ${req.path}`, err);
  res.status(500).json({ error: 'server', message: 'Un problème est survenu de notre côté. Réessayez dans un instant.' });
};
