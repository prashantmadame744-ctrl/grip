import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getDatabase } from './server/database/db.ts';
import { seedDatabaseIfEmpty } from './server/database/seed.ts';
import { createApiRouter } from './server/routes/api.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT ?? 3000);

  app.use(express.json({ limit: '1mb' }));

  // Initialize SQLite database & seed 120 synthetic Indian municipal grievances on first run
  const db = getDatabase();
  const seedSummary = seedDatabaseIfEmpty(db, false);
  if (seedSummary.seeded) {
    console.log(
      `[GRIP AI] Seeded ${seedSummary.complaintsCount} synthetic municipal grievances and ${seedSummary.clustersCount} issue clusters.`
    );
  } else {
    console.log(
      `[GRIP AI] Loaded SQLite database (${seedSummary.complaintsCount} grievances, ${seedSummary.clustersCount} clusters).`
    );
  }

  // Mount API routes
  app.use('/api', createApiRouter(db));

  // Development: mount Vite middlewares; Production: serve built dist/
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[GRIP AI] Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[GRIP AI] Fatal startup error:', err);
  process.exit(1);
});
