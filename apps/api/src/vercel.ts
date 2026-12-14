import type { Request, Response } from 'express';
import { createApp } from './app.js';
import { ensureInitialized } from './bootstrap.js';

const app = createApp();

export default async function handler(req: Request, res: Response) {
  await ensureInitialized();
  return app(req, res);
}
