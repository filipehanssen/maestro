import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const raiz = path.dirname(fileURLToPath(import.meta.url));

function remotoLigado(): boolean {
  try {
    return JSON.parse(readFileSync(path.join(raiz, 'admin-senhas.json'), 'utf8')).remoto === true;
  } catch {
    return false;
  }
}

// Sem a opção de acesso remoto, pedidos vindos da rede (dev:lan) recebem 404.
const soLocal = (req: { socket: { remoteAddress?: string } }) => {
  const a = req.socket.remoteAddress ?? '';
  const local = a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
  return local || remotoLigado() ? undefined : false;
};

export default defineConfig({
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api/admin': { target: 'http://127.0.0.1:3001', bypass: soLocal, xfwd: true },
      '/admin': { target: 'http://127.0.0.1:3001', bypass: soLocal, xfwd: true },
      '/api': { target: 'http://127.0.0.1:3001', xfwd: true },
    },
  },
  build: {
    outDir: 'dist',
    target: 'es2022',
    sourcemap: false,
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});

