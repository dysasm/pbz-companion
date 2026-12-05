import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { type Plugin, defineConfig } from 'vite';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

function previewFixture(): Plugin {
  const serve = (
    req: { url?: string },
    res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (b?: string) => void },
    next: () => void,
  ) => {
    if (!req.url?.startsWith('/__preview/fixture.json')) {
      next();
      return;
    }
    const url = new URL(req.url, 'http://localhost');
    const name = (url.searchParams.get('name') ?? 'synthetic').replace(/[^a-zA-Z0-9_-]/g, '');
    const source = process.env.PBZ_PREVIEW_FIXTURE ?? join(repoRoot, 'target', 'ui-fixture');
    const target = existsSync(source) && statSync(source).isDirectory() ? join(source, `${name}.json`) : source;
    if (!existsSync(target)) {
      res.statusCode = 404;
      res.end(`Preview fixture not found: ${target}`);
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    res.end(readFileSync(target, 'utf8'));
  };

  return {
    name: 'pbz-preview-fixture',
    configureServer(server) {
      server.middlewares.use(serve);
    },
    configurePreviewServer(server) {
      server.middlewares.use(serve);
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), previewFixture()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  clearScreen: false,
  server: {
    host: '127.0.0.1',
    port: 1420,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 1421,
    strictPort: true,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    outDir: mode === 'preview' ? 'dist-preview' : 'dist',
    rolldownOptions:
      mode === 'preview' ? { input: fileURLToPath(new URL('./preview.html', import.meta.url)) } : undefined,
  },
}));
