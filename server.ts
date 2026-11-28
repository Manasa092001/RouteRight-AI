/**
 * Purpose: Full-stack Express server entry point for RouteRight AI.
 * Use cases: Exposes secure server-side Gemini road scan and intelligence API endpoints
 * under /api/*, mounts Vite dev middleware in development, serves built static assets
 * from dist/ in production, and listens on PORT (3000 default, Cloud Run compatible).
 */

import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { APP_CONFIG, resolveGeminiModelName } from './server/config/appConfig';
import { emergencyRouter } from './server/routes/emergencyRoutes';
import { intelligenceRouter } from './server/routes/intelligenceRoutes';
import { navigationRouter } from './server/routes/navigationRoutes';
import { roadScanRouter } from './server/routes/roadScanRoutes';
import { logError, logInfo } from './server/utils/logger';

/**
 * Creates, configures, and starts the RouteRight AI HTTP server.
 */
async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  const httpServer = http.createServer(app);

  app.use(express.json({ limit: APP_CONFIG.upload.jsonBodyLimit }));

  // Serve favicon cleanly for browsers that directly request /favicon.ico
  const faviconSvgPath = path.resolve(process.cwd(), 'public', 'favicon.svg');
  app.get('/favicon.ico', (_req: Request, res: Response) => {
    if (fs.existsSync(faviconSvgPath)) {
      res.setHeader('Content-Type', 'image/svg+xml');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(faviconSvgPath);
      return;
    }
    res.status(204).end();
  });

  // Lightweight health check for Cloud Run readiness/liveness probes
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'routeright-ai',
      modelName: resolveGeminiModelName(),
      timestamp: new Date().toISOString(),
    });
  });

  // Disable HTTP caching on API endpoints so vehicle switches never serve stale responses
  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    next();
  });

  app.use('/api/road-scan', roadScanRouter);
  app.use('/api/navigation', navigationRouter);
  app.use('/api/emergency', emergencyRouter);
  app.use('/api', intelligenceRouter);

  // Express JSON body limit / syntax error handler
  app.use((err: Error, _req: Request, res: Response, next: NextFunction) => {
    if (!err) {
      next();
      return;
    }
    const status = 'status' in err && typeof err.status === 'number' ? err.status : 500;
    logError('expressErrorHandler', 'Request failed before route completion', {
      status,
      reason: err.message,
    });
    res.status(status).json({
      error:
        status === 413
          ? 'Uploaded photographs are too large together. Try fewer or smaller images.'
          : 'The request could not be processed.',
      code: 'INVALID_INPUT',
      retryable: false,
    });
  });

  if (APP_CONFIG.nodeEnv !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        // Attach Vite's WebSocket to the shared HTTP server on PORT (3000)
        // instead of spawning an unreachable standalone port-24678 listener.
        ws: { server: httpServer },
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          }
        },
      }),
    );
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(APP_CONFIG.port, '0.0.0.0', () => {
    logInfo('startServer', 'RouteRight AI server listening', {
      port: APP_CONFIG.port,
      nodeEnv: APP_CONFIG.nodeEnv,
      modelName: resolveGeminiModelName(),
    });
  });
}

startServer().catch((error) => {
  logError('startServer', 'Fatal server startup error', {
    reason: error instanceof Error ? error.message : String(error),
  });
  process.exit(1);
});
