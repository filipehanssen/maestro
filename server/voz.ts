export function limparFala(texto: string, idioma: 'pt-PT' | 'en'): string {
  const sustenido = idioma === 'en' ? ' sharp' : ' sustenido';
  const bemol = idioma === 'en' ? ' flat' : ' bemol';
  const duploS = idioma === 'en' ? ' double sharp' : ' sustenido dobrado';
  const duploB = idioma === 'en' ? ' double flat' : ' bemol dobrado';
  return texto
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[♯][♯]|𝄪/g, duploS)
    .replace(/[♭][♭]|𝄫/g, duploB)
    .replace(/♯/g, sustenido)
    .replace(/♭/g, bemol)
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 8000);
}

export async function sintetizar(texto: string, idioma: 'pt-PT' | 'en', voz: string, chave: string, sinal: AbortSignal) {
  const limpo = limparFala(texto, idioma);
  if (!limpo) return { ok: false as const, codigo: 'vazio', caracteres: 0 };
  const res = await fetch('https://api.x.ai/v1/tts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${chave}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      text: limpo,
      language: idioma === 'en' ? 'en' : 'pt-PT',
      voice_id: voz,
      output_format: { codec: 'mp3', sample_rate: 24000, bit_rate: 128000 },
    }),
    signal: sinal,
  });
  if (!res.ok) return { ok: false as const, codigo: String(res.status), caracteres: limpo.length };
  const bytes = Buffer.from(await res.arrayBuffer());
  return { ok: true as const, bytes, caracteres: limpo.length, tipo: res.headers.get('content-type') || 'audio/mpeg' };
}
