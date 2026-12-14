import express from 'express';
import { createApp } from './app.js';
import { ensureInitialized } from './bootstrap.js';

const app = express();
const coreApp = createApp();

app.use((_req, _res, next) => {
  ensureInitialized()
    .then(() => next())
    .catch((err) => next(err));
});

app.use(coreApp);

export default app;
