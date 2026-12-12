import type { I18n } from '../i18n/index.js';

export function nomeEscrito(escrita: string, t: I18n['t']): string {
  const m = /^([A-G])(##|#|bb|b)?\d$/.exec(escrita);
  if (!m) return escrita;
  const letra = t(`nota.${m[1]}`);
  const acc =
    m[2] === '##'
      ? t('acidente.duploSustenido')
      : m[2] === '#'
        ? t('acidente.sustenido')
        : m[2] === 'bb'
          ? t('acidente.duploBemol')
          : m[2] === 'b'
            ? t('acidente.bemol')
            : '';
  return letra + acc;
}

export function fraseSoa(soa: string | null, t: I18n['t']): string | null {
  if (!soa) return null;
  return t('enarmonia', { nota: nomeEscrito(soa, t) });
}
