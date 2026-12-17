import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import {createServer as createViteServer} from 'vite';
import {initDatabase} from './src/server/db.ts';
import {attachRealtimeServer} from './src/server/realtime.ts';
import {createApiRouter} from './src/server/routes.ts';

async function startServer(): Promise<void> {
  initDatabase();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({limit: '3mb'}));

  // Mount API routes
  app.use('/api', createApiRouter());

  // Catch unmatched /api routes cleanly
  app.use('/api', (_req, res) => {
    res.status(404).json({error: 'API endpoint not found'});
  });

  const server = http.createServer(app);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: {
          server,
          path: '/__vite_hmr',
        },
        hmr:
          process.env.DISABLE_HMR === 'true'
            ? false
            : {
                server,
                path: '/__vite_hmr',
              },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  attachRealtimeServer(server);

  const PORT = Number(process.env.PORT || 3000);
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`RasoiOS full-stack server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start RasoiOS server:', err);
  process.exit(1);
});
