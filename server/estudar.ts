import { interpretarDestilado } from './extrair-material.js';

export function destilarXai(chave: string, modelo: string): (texto: string) => Promise<{ titulo: string; conteudo: string } | null> {
  return async (texto) => {
    if (!chave || !texto.trim()) return null;
    const res = await fetch('https://api.x.ai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + chave, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: modelo,
        temperature: 0.2,
        messages: [
          {
            role: 'user',
            content:
              'Destila o material abaixo num assunto de repertório para o Maestro, professor da Hanssen Academia de Música. Responde só com JSON {"titulo":"...","conteudo":"..."}. ' +
              'O conteudo é o que o Maestro precisa de saber para ensinar, em português de Portugal, enxuto, sem copiar o original na íntegra. ' +
              'Diz «teclado musical», nunca outro nome para o instrumento de teclas. Se o material não for de música, diz isso em poucas linhas no conteudo.\n\nMaterial:\n' +
              texto.slice(0, 24_000),
          },
        ],
      }),
    });
    if (!res.ok) return null;
    const dados = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return interpretarDestilado(dados.choices?.[0]?.message?.content ?? '');
  };
}

export function transcreverXai(chave: string): (nome: string, mime: string, bytes: Buffer) => Promise<string | null> {
  return async (nome, mime, bytes) => {
    if (!chave || !bytes.length) return null;
    const corpo = new FormData();
    corpo.append('model', 'grok-2-audio');
    corpo.append('file', new Blob([bytes], { type: mime || 'application/octet-stream' }), nome || 'audio');
    const res = await fetch('https://api.x.ai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + chave },
      body: corpo,
    });
    if (!res.ok) return null;
    const dados = (await res.json()) as { text?: unknown };
    return typeof dados.text === 'string' ? dados.text.trim().slice(0, 24_000) : null;
  };
}
