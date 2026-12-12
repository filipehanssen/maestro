import { spawn } from 'node:child_process';
import os from 'node:os';

const host = process.env.HOST || '127.0.0.1';
const api = spawn('npx', ['tsx', 'server/index.ts'], {
  env: { ...process.env, PORT: '3001', MODO: 'api', HOST: '127.0.0.1' },
  stdio: 'inherit',
});
const vite = spawn('npx', ['vite', '--host', host, '--port', '5173', '--strictPort'], {
  stdio: 'inherit',
});

function ipLocal() {
  for (const lista of Object.values(os.networkInterfaces())) {
    for (const rede of lista ?? []) {
      if (rede.family === 'IPv4' && !rede.internal) return rede.address;
    }
  }
  return null;
}

if (host === '0.0.0.0') {
  const ip = ipLocal();
  console.log(ip ? `No iPhone, na mesma rede Wi-Fi, abre http://${ip}:5173` : 'Não encontrei o endereço do Mac na rede.');
} else {
  console.log('Abre http://localhost:5173');
}

function parar() {
  api.kill();
  vite.kill();
  process.exit(0);
}
process.on('SIGINT', parar);
process.on('SIGTERM', parar);
api.on('exit', (codigo) => {
  if (codigo) vite.kill();
});
