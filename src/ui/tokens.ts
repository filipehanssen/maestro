export const FUNCAO_COR = {
  fundamental: '#18E7FF',
  terca: '#8B3AFF',
  quinta: '#FFB63E',
  setima: '#F93EB7',
  extensao: '#2B6BFF',
  neutra: '#EEF1FF',
} as const;

export const FUNCAO_COR_TEXTO = {
  fundamental: '#18E7FF',
  terca: '#A08CFF',
  quinta: '#FFB63E',
  setima: '#FF6FCB',
  extensao: '#7FA6FF',
  neutra: '#EEF1FF',
} as const;

export const TOKENS = {
  fundo: '#080916',
  texto: '#EEF1FF',
  textoSuave: '#C9CBE4',
  legenda: '#B9B8D7',
  contorno: '#9AA3C7',
  foco: '#7FA6FF',
  marfim: '#D4C4A8',
  teclaPreta: '#171822',
  mensagem: '#121428',
  mensagemAluno: '#1B1830',
  linha: '#2A2C44',
} as const;

export function luminancia(hex: string): number {
  const n = hex.replace('#', '');
  const canais = [0, 2, 4].map((i) => {
    const c = parseInt(n.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * canais[0] + 0.7152 * canais[1] + 0.0722 * canais[2];
}

export function contraste(a: string, b: string): number {
  const L1 = luminancia(a);
  const L2 = luminancia(b);
  const hi = Math.max(L1, L2);
  const lo = Math.min(L1, L2);
  return (hi + 0.05) / (lo + 0.05);
}

/** As cores da interface vivem no :root de estilos.css. Esta função não as pisa. */
export function aplicarTokens(_raiz: HTMLElement = document.documentElement) {
  void _raiz;
}
