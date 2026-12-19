import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();

import express from 'express';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { testConnection, initializeDatabaseSchema, dbConfig, getPool } from './src/db/mysql';
import { apiRouter } from './src/db/apiRoutes';
import { registerRelatoriosArquivosRoute } from './src/db/relatoriosArmasApi';
import { renderTermosDeServicoHtml, renderPoliticaDePrivacidadeHtml } from './src/server/legalPages';
import { realtimeMutationMiddleware, registerRealtimeStreamRoute } from './src/server/realtimeHub';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

  app.use(
    express.json({
      limit: '50mb',
      verify: (req: any, _res, buf) => {
        if (buf && buf.length > 0) {
          req.rawBody = buf;
        }
      }
    })
  );
  app.use(express.urlencoded({ limit: '50mb', extended: true }));

  // Lightweight authenticated SSE stream for real-time cross-client updates
  registerRealtimeStreamRoute(app, getPool);
  app.use('/api', realtimeMutationMiddleware);

  // Mount MySQL CRUD endpoints
  app.use('/api', apiRouter);

  // Ensure any Express middleware error on /api (e.g. 413 Payload Too Large, invalid JSON) always responds with JSON
  app.use('/api', (err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!err) return next();
    const status = Number(err?.status || err?.statusCode || (err?.type === 'entity.too.large' ? 413 : 500));
    const message =
      err?.type === 'entity.too.large'
        ? 'O arquivo enviado excede o tamanho máximo suportado pelo servidor.'
        : err?.message || 'Erro interno ao processar requisição na API.';
    if (!res.headersSent) {
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
    }
  });

  // Mount HTTPS PDF delivery route for Make.com / WhatsApp reports
  registerRelatoriosArquivosRoute(app, { getPool });

  // API Routes
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      app: 'Armeria - Gestão de Armas e Munições',
      database: {
        type: 'MySQL',
        name: dbConfig.database,
        user: dbConfig.user,
        host: dbConfig.host,
        port: dbConfig.port
      }
    });
  });

  // MySQL Database Status Endpoint
  app.get('/api/db/status', async (req, res) => {
    const status = await testConnection();
    res.status(status.success ? 200 : 500).json(status);
  });

  // MySQL Database Schema Initialization Endpoint
  app.post('/api/db/init', async (req, res) => {
    const result = await initializeDatabaseSchema();
    res.status(result.success ? 200 : 500).json(result);
  });

  // MySQL Non-sensitive Config Endpoint
  app.get('/api/db/config', (req, res) => {
    res.json({
      type: 'MySQL',
      database: dbConfig.database,
      user: dbConfig.user,
      host: dbConfig.host,
      port: dbConfig.port
    });
  });

  // Public legal pages required by Meta for Developers (WhatsApp Business API)
  app.get(['/termos-de-servico', '/terms-of-service', '/termos'], (_req, res) => {
    res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(renderTermosDeServicoHtml());
  });

  app.get(['/politica-de-privacidade', '/privacy-policy'], (_req, res) => {
    res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(renderPoliticaDePrivacidadeHtml());
  });

  // Handle favicon.ico requests gracefully
  app.get('/favicon.ico', (req, res) => res.status(204).end());

  // Vite middleware for development vs static serve for production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (result?.code) {
          const safeCode = result.code.replace(
            'await wsTransport.connect(handlers);',
            'return;'
          );
          res.status(200).setHeader('Content-Type', 'application/javascript; charset=utf-8').send(safeCode);
          return;
        }
      } catch {
        // Fallback to default Vite middleware
      }
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      const indexPath = path.join(distPath, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(503).send('<html><body><h2>Aplica&ccedil;&atilde;o inicializando...</h2><p>O build da aplica&ccedil;&atilde;o ainda n&atilde;o foi gerado no servidor. Execute <code>npm run build</code> no terminal da Hostinger.</p></body></html>');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Armeria] Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
