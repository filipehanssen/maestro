import { stdin, stdout } from 'node:process';
import path from 'node:path';
import { gravarSenhas, hashDe, lerSenhas } from './acesso.js';
import { raizProjeto } from './env.js';

function lerOculta(rotulo: string): Promise<string> {
  stdout.write(rotulo);
  if (!stdin.isTTY) {
    return new Promise((resolve, reject) => {
      const pedacos: Buffer[] = [];
      stdin.on('data', (p) => pedacos.push(Buffer.isBuffer(p) ? p : Buffer.from(p)));
      stdin.on('end', () => resolve(Buffer.concat(pedacos).toString('utf8').replace(/\r?\n$/, '')));
      stdin.on('error', reject);
    });
  }
  return new Promise((resolve) => {
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let palavra = '';
    const aoDado = (c: string) => {
      if (c === '\u0003') {
        stdout.write('\n');
        process.exit(1);
      }
      if (c === '\r' || c === '\n') {
        stdin.setRawMode(false);
        stdin.pause();
        stdin.off('data', aoDado);
        stdout.write('\n');
        resolve(palavra);
        return;
      }
      if (c === '\u007f' || c === '\b') {
        palavra = palavra.slice(0, -1);
        return;
      }
      if (c >= ' ') palavra += c;
    };
    stdin.on('data', aoDado);
  });
}

/** Define ou substitui a palavra-passe de administrador. Não escreve a palavra-passe. */
export async function definirSenhaAdmin(): Promise<void> {
  const palavra = (await lerOculta('Nova palavra-passe de administrador: ')).trim();
  if (palavra.length < 8 || palavra.length > 200) {
    stdout.write('A palavra-passe precisa de 8 a 200 caracteres. Nada foi guardado.\n');
    process.exitCode = 1;
    return;
  }
  const caminho = path.join(raizProjeto(), 'admin-senhas.json');
  const atual = lerSenhas(caminho);
  gravarSenhas(caminho, { admin: hashDe(palavra), teste: atual.teste, remoto: atual.remoto });
  stdout.write('Palavra-passe de administrador guardada. A anterior deixou de servir.\n');
  stdout.write('Para recuperar o acesso, corre outra vez: npm run admin:senha\n');
}
