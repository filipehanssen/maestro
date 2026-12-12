import en from './en.json';
import pt from './pt-PT.json';

export type Idioma = 'pt-PT' | 'en';

const dicionarios: Record<Idioma, Record<string, string>> = {
  'pt-PT': pt,
  en,
};

export function chavesDoIdioma(idioma: Idioma): string[] {
  return Object.keys(dicionarios[idioma]).sort();
}

export function criarI18n(inicial: Idioma) {
  let idioma = inicial;
  const ouvintes = new Set<() => void>();

  function t(chave: string, vars?: Record<string, string>): string {
    let texto = dicionarios[idioma][chave] ?? dicionarios['pt-PT'][chave] ?? chave;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) texto = texto.replaceAll(`{${k}}`, v);
    }
    return texto;
  }

  return {
    t,
    get idioma() {
      return idioma;
    },
    setIdioma(novo: Idioma) {
      idioma = novo;
      document.documentElement.lang = novo;
      localStorage.setItem('maestro-idioma', novo);
      for (const ouvir of ouvintes) ouvir();
    },
    aoMudar(fn: () => void) {
      ouvintes.add(fn);
    },
  };
}

export type I18n = ReturnType<typeof criarI18n>;

export function idiomaInicial(): Idioma {
  const pedido = new URLSearchParams(location.search).get('lang');
  if (pedido === 'en' || pedido === 'pt') {
    const idioma: Idioma = pedido === 'en' ? 'en' : 'pt-PT';
    localStorage.setItem('maestro-idioma', idioma);
    return idioma;
  }
  const guardado = localStorage.getItem('maestro-idioma');
  if (guardado === 'en' || guardado === 'pt-PT') return guardado;
  return 'pt-PT';
}
