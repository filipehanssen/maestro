import type { Funcao } from '../tradutor/tipos.js';

const SVG = 'http://www.w3.org/2000/svg';

export const FORMA: Record<Funcao, 'circulo' | 'losango' | 'triangulo' | 'quadrado' | 'cruz' | 'anel'> = {
  fundamental: 'circulo',
  terca: 'losango',
  quinta: 'triangulo',
  setima: 'quadrado',
  extensao: 'cruz',
  neutra: 'anel',
};

export function svgForma(funcao: Funcao): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('forma', FORMA[funcao]);
  const por = (nome: string, attrs: Record<string, string>) => {
    const el = document.createElementNS(SVG, nome);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    svg.appendChild(el);
  };
  if (funcao === 'fundamental') por('circle', { cx: '12', cy: '12', r: '6.5', fill: 'currentColor' });
  else if (funcao === 'terca') por('polygon', { points: '12,4.5 19.5,12 12,19.5 4.5,12', fill: 'currentColor' });
  else if (funcao === 'quinta') por('polygon', { points: '12,4.2 20.2,19.2 3.8,19.2', fill: 'currentColor' });
  else if (funcao === 'setima') por('rect', { x: '5.2', y: '5.2', width: '13.6', height: '13.6', rx: '1.2', fill: 'currentColor' });
  else if (funcao === 'extensao') {
    por('path', { d: 'M12 4.5v15M4.5 12h15', fill: 'none', stroke: 'currentColor', 'stroke-width': '3.2', 'stroke-linecap': 'round' });
  } else {
    por('circle', { cx: '12', cy: '12', r: '6.2', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.4' });
  }
  return svg;
}
