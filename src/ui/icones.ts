const SVG = 'http://www.w3.org/2000/svg';

function base(): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.75');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  return svg;
}

function caminho(svg: SVGSVGElement, d: string) {
  const el = document.createElementNS(SVG, 'path');
  el.setAttribute('d', d);
  svg.appendChild(el);
}

export type NomeIcone =
  | 'enviar' | 'parar' | 'mic' | 'voz-on' | 'voz-off' | 'ajustes' | 'play' | 'chevron'
  | 'teclado' | 'guitarra' | 'atalho-1' | 'atalho-2' | 'atalho-3' | 'atalho-4';

export function icone(nome: NomeIcone): SVGSVGElement {
  const svg = base();
  svg.classList.add('icone', `icone-${nome}`);
  if (nome === 'enviar') caminho(svg, 'M5 12h14M13 6l6 6-6 6');
  else if (nome === 'parar') {
    const r = document.createElementNS(SVG, 'rect');
    r.setAttribute('x', '7');
    r.setAttribute('y', '7');
    r.setAttribute('width', '10');
    r.setAttribute('height', '10');
    r.setAttribute('rx', '1.5');
    r.setAttribute('fill', 'currentColor');
    r.setAttribute('stroke', 'none');
    svg.appendChild(r);
  } else if (nome === 'mic') caminho(svg, 'M12 4a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V7a3 3 0 0 0-3-3zM8 11a4 4 0 0 0 8 0M12 15v4M9 19h6');
  else if (nome === 'voz-on') caminho(svg, 'M5 10v4M8 8v8M11 6v12M15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a6.5 6.5 0 0 1 0 10M20.5 5a9 9 0 0 1 0 14');
  else if (nome === 'voz-off') caminho(svg, 'M5 10v4M8 8v8M11 6v12M16 9l5 6M21 9l-5 6');
  else if (nome === 'ajustes') caminho(svg, 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM12 3.5v2.2M12 18.3V21M4.8 6.2l1.6 1.6M17.6 16.2l1.6 1.6M3.5 12h2.2M18.3 12H21M4.8 17.8l1.6-1.6M17.6 7.8l1.6-1.6');
  else if (nome === 'play') caminho(svg, 'M8 5.5v13l11-6.5-11-6.5z');
  else if (nome === 'chevron') caminho(svg, 'M6 14l6-6 6 6');
  else if (nome === 'teclado') {
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('stroke', 'none');
    const corpo = document.createElementNS(SVG, 'path');
    corpo.setAttribute('fill-rule', 'evenodd');
    corpo.setAttribute('d', 'M3 6.5h18v12H3zM5.7 6.5h2.1v6.6H5.7zM9.15 6.5h2.1v6.6h-2.1zM15.85 6.5h2.1v6.6h-2.1zM6.85 6.5h.55v12h-.55zM10.3 6.5h.55v12h-.55zM13.75 6.5h.55v12h-.55zM17.2 6.5h.55v12h-.55z');
    svg.appendChild(corpo);
  } else if (nome === 'guitarra') {
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('stroke', 'none');
    const corpo = document.createElementNS(SVG, 'path');
    corpo.setAttribute('fill-rule', 'evenodd');
    corpo.setAttribute('d', 'M9 1.4h6l-.4 1.5H9.4L9 1.4zm.2 1.5h.9v1.1H9.2zm4.7 0h.9v1.1h-.9zM10.8 2.9h2.4v6.4h-2.4zM12 9.1c-2.8.35-5.2 1.7-5.6 3.5-.3 1.15.5 2.05 1.6 2.45-1 .7-1.35 2.15-.35 3.15 1.35 1.35 3.55 1.7 5.15.7.2-.15.35-.15.55 0 1.6 1 3.8.65 5.15-.7 1-1 .65-2.45-.35-3.15 1.1-.4 1.9-1.3 1.6-2.45-.4-1.8-2.8-3.15-5.6-3.5zM12 15.2a1.55 1.55 0 1 0 .01 3.1 1.55 1.55 0 0 0-.01-3.1z');
    svg.appendChild(corpo);
  }
  else if (nome === 'atalho-1') caminho(svg, 'M4 18V6l8 6 8-6v12');
  else if (nome === 'atalho-2') caminho(svg, 'M5 16V8l4 5 4-5 4 5v3');
  else if (nome === 'atalho-3') caminho(svg, 'M4 16V8h4l4 8h4V8h4');
  else caminho(svg, 'M5 12h14M12 5v14M8 8h8v8H8z');
  return svg;
}
