import { STOPS_HALO } from './halo.js';

export type EstadoEsfera = 'wake' | 'idle' | 'listen' | 'think' | 'speak' | 'music' | 'celebrate';

type Ponto = {
  y: number;
  a: number;
  rr: number;
  p: number;
  s: number;
  dr: number;
  da: number;
  x: number;
  z: number;
};

const NOMES: Record<EstadoEsfera, string> = {
  wake: 'A DESPERTAR',
  idle: 'EM REPOUSO',
  listen: 'A OUVIR',
  think: 'A PENSAR',
  speak: 'A FALAR',
  music: 'RESSONÂNCIA MUSICAL',
  celebrate: 'UMA NOVA CONQUISTA',
};

const CORES = [
  [24, 231, 255],
  [43, 107, 255],
  [139, 58, 255],
  [249, 62, 183],
  [255, 182, 62],
];

export function createMaestro(
  c: HTMLCanvasElement,
  onState: (estado: EstadoEsfera, legenda: string) => void = () => {},
  options: { light?: number; particles?: number } = {},
) {
  const obtido = c.getContext('2d');
  if (!obtido) throw new Error('Canvas 2D indisponível');
  const ctx = obtido;
  const movimento = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reduzido = movimento.matches;
  let w0 = 0;
  let h0 = 0;
  let rBase = 0;
  let tamanhoVisto = '';

  function palco(): HTMLElement | null {
    return c.parentElement;
  }

  function medirPalco() {
    const caixa = palco();
    if (!caixa) return;
    w0 = caixa.clientWidth;
    h0 = caixa.clientHeight;
    rBase = Math.min(w0 * 0.32, h0 * 0.35);
    caixa.style.setProperty('--r-esfera', `${rBase}px`);
  }
  let mode: EstadoEsfera = 'wake';
  let start = performance.now() / 1000;
  let pulsoEm = start;
  let energy = 0.1;
  let formation = 0;
  let rotation = 0;
  let light = options.light ?? 1.35;
  let nivelVoz = -1;
  let frame = 0;
  let ultimo = performance.now();
  let noEcra = true;
  let activo = true;

  const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const smooth = (x: number) => {
    x = clamp(x);
    return x * x * (3 - 2 * x);
  };
  const rgb = (u: number) => {
    const v = clamp(u) * 4;
    const i = Math.min(3, Math.floor(v));
    const f = v - i;
    return CORES[i].map((n, j) => Math.round(n + (CORES[i + 1][j] - n) * f)).join(',');
  };
  const N = options.particles ?? 2700;
  const points: Ponto[] = [];
  for (let i = 0; i < N; i++) {
    const y = 1 - (2 * (i + 0.5)) / N;
    points.push({
      y,
      a: i * 2.39996323,
      rr: Math.sqrt(1 - y * y),
      p: Math.random() * 6.283,
      s: 0.7 + Math.random() * 0.6,
      dr: 1.6 + Math.random() * 1.9,
      da: Math.random() * 6.283,
      x: 0,
      z: 0,
    });
  }
  const dust = Array.from({ length: 140 }, (_, i) => ({
    a: i * 2.39996,
    r: 1.05 + Math.random() * 0.65,
    p: Math.random() * 6.28,
    s: 0.25 + Math.random() * 1.1,
    v: 0.025 + Math.random() * 0.08,
  }));
  const sparks = Array.from({ length: 150 }, (_, i) => ({
    a: i * 2.39996,
    v: 0.25 + Math.random() * 0.8,
    p: Math.random(),
    s: 0.5 + Math.random() * 1.8,
  }));
  const wave = (x: number) => {
    const u = (x + 1) / 2;
    return (
      -0.22 +
      0.86 * Math.exp(-((u - 0.24) ** 2) / 0.016) -
      0.23 * Math.exp(-((u - 0.54) ** 2) / 0.008) +
      0.43 * Math.exp(-((u - 0.78) ** 2) / 0.012) +
      0.09 * u
    );
  };
  const dot = (x: number, y: number, r: number, col: string, a: number) => {
    if (a < 0.006) return;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0.15, r), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${col},${clamp(a)})`;
    ctx.fill();
  };
  const halo = (x: number, y: number, r: number, col: string, a: number) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    for (const [fracao, fator] of STOPS_HALO) g.addColorStop(fracao, `rgba(${col},${clamp(a * fator)})`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };

  function select(m: EstadoEsfera, pulso: boolean) {
    if (!Object.hasOwn(NOMES, m)) throw new Error('Estado inválido');
    const jaMusica = mode === 'music' && m === 'music';
    mode = m;
    start = performance.now() / 1000;
    if (m === 'wake') formation = 0;
    if (m === 'music' && (!jaMusica || pulso)) pulsoEm = start;
    onState(m, NOMES[m]);
  }

  let cacheClasse = -1;
  let cachePontos: Ponto[] = points;
  function subconjunto(h: number): Ponto[] {
    const classe = h < 80 ? 1 : 0;
    if (classe === cacheClasse) return cachePontos;
    cacheClasse = classe;
    if (classe === 0) {
      cachePontos = points;
      return cachePontos;
    }
    const n = Math.min(points.length, 800);
    const passo = points.length / n;
    cachePontos = [];
    for (let i = 0; i < n; i++) cachePontos.push(points[Math.floor(i * passo)]);
    return cachePontos;
  }

  function draw(ms: number) {
    if (!activo) return;
    const t = ms / 1000;
    const age = t - start;
    const idadePulso = t - pulsoEm;
    if (!w0 || !h0 || !rBase) medirPalco();
    const w = c.clientWidth;
    const h = c.clientHeight;
    const d = Math.min(devicePixelRatio || 1, 2);
    if (!w || !h || !rBase || w > 4000 || h > 4000) {
      if (!reduzido) frame = requestAnimationFrame(draw);
      return;
    }
    const emTransicao = palco()?.dataset.transicao === '1';
    if (!emTransicao && (c.width !== Math.round(w * d) || c.height !== Math.round(h * d))) {
      c.width = Math.round(w * d);
      c.height = Math.round(h * d);
      c.dataset.resolucoes = String(Number(c.dataset.resolucoes ?? '0') + 1);
    }
    const dt = Math.min(0.05, Math.max(0, (ms - ultimo) / 1000));
    ultimo = ms;
    const k = reduzido ? 0 : dt * 60;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, w, h);
    c.dataset.desenhos = String(Number(c.dataset.desenhos ?? '0') + 1);
    if (!reduzido && ((mode === 'wake' && age > 4.5) || (mode === 'celebrate' && age > 4.8) || (mode === 'music' && age > 3.8))) {
      select('idle', false);
    }
    const idade = t - start;
    const alvo = { wake: 0.65, idle: 0.12, listen: 0.42, think: 0.62, speak: 0.82, music: 0.95, celebrate: 1 }[mode];
    if (reduzido) {
      energy = alvo;
      formation = 1;
    } else {
      energy += (alvo - energy) * (1 - 0.965 ** k);
      formation = mode === 'wake' ? smooth(idade / 3.6) : formation + (1 - formation) * (1 - 0.96 ** k);
      rotation += (0.002 + energy * 0.003) * k;
    }
    const cx = rBase * 0.9 + w0 / 2;
    const cy = rBase * 0.9 + h0 * 0.49;
    const r = rBase * (reduzido ? 1 : 1 + 0.014 * Math.sin(t * 1.9) + energy * 0.012 * Math.sin(t * 3));
    const note = mode === 'music' && !reduzido ? (1 - Math.exp(-idadePulso * 24)) * Math.exp(-idadePulso * 1.3) : 0;
    const celebration = mode === 'celebrate' && !reduzido ? Math.exp(-idade * 0.65) : 0;
    const breath = (reduzido ? 1 : 0.91 + 0.09 * Math.sin(t * 1.9)) * (0.25 + 0.75 * formation) * light * (1 + energy * 0.22 + note * 0.4 + celebration * 0.3);
    const pequena = r < 48;
    ctx.globalCompositeOperation = 'screen';
    halo(cx, cy, r * 2.05, '105,76,239', 0.34 * breath);
    halo(cx - r * 0.62, cy - r * 0.28, r * 1.45, '25,128,255', 0.38 * breath);
    halo(cx + r * 0.64, cy + r * 0.22, r * 1.4, '220,48,165', 0.31 * breath);
    halo(cx + r * 0.52, cy + r * 0.68, r * 1.12, '255,119,51', 0.16 * breath);
    halo(cx - r * 0.08, cy - r * 0.82, r * 1.1, '112,137,255', 0.2 * breath);
    const corona = ctx.createRadialGradient(cx, cy, r * 0.78, cx, cy, r * 1.55);
    corona.addColorStop(0, 'rgba(100,130,255,0)');
    corona.addColorStop(0.27, `rgba(155,146,255,${clamp(0.24 * breath)})`);
    corona.addColorStop(0.5, `rgba(108,91,255,${clamp(0.12 * breath)})`);
    corona.addColorStop(1, 'rgba(80,60,220,0)');
    ctx.fillStyle = corona;
    ctx.fillRect(0, 0, w, h);
    if (!pequena) {
      for (const s of dust) {
        const a = s.a + (reduzido ? 0 : t * s.v);
        const rr = s.r * r * (1 + celebration * 0.2);
        const tw = reduzido ? 0.4 : (0.5 + 0.5 * Math.sin(t * 1.4 + s.p)) ** 3;
        dot(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.91, s.s, rgb((Math.cos(a) + 1) / 2), tw * 0.55 * formation);
      }
    }
    for (let k = 0; k < 3; k++) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.5 + k * 0.7 + (reduzido ? 0 : Math.sin(t * 0.2 + k) * 0.15));
      const a = (reduzido ? 0.4 : t * 0.3) + k * 2.1;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * (1.15 + k * 0.06), r * (0.28 + k * 0.09), 0, a, a + 1.9);
      ctx.strokeStyle = `rgba(${rgb(k / 2)},${(0.1 + energy * 0.14) * formation})`;
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'source-over';
    const core = ctx.createRadialGradient(cx - r * 0.28, cy - r * 0.3, 0, cx, cy, r);
    core.addColorStop(0, `rgba(27,32,78,${formation * 0.91})`);
    core.addColorStop(0.8, `rgba(7,10,31,${formation * 0.95})`);
    core.addColorStop(1, `rgba(33,22,82,${formation * 0.82})`);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, 6.283);
    ctx.fillStyle = core;
    ctx.fill();
    ctx.globalCompositeOperation = 'screen';
    const usados = subconjunto(h);
    for (const p of usados) {
      const ang = p.a + rotation;
      p.x = p.rr * Math.sin(ang);
      p.z = p.rr * Math.cos(ang);
    }
    usados.sort((a, b) => a.z - b.z);
    for (const p of usados) {
      const { x, y, z } = p;
      const u = (x + 1) / 2;
      const voice =
        mode === 'speak'
          ? nivelVoz >= 0
            ? 0.1 * nivelVoz * (0.65 + 0.35 * Math.sin(x * 9))
            : 0.07 * energy * Math.sin(t * 10 - x * 11) * (0.6 + 0.4 * Math.sin(t * 3))
          : mode === 'listen'
            ? 0.027 * Math.sin(t * 4 + x * 6)
            : 0;
      const distance = Math.abs(y - wave(x) - (reduzido ? 0 : voice));
      const band = Math.exp(-((distance / (0.12 - 0.047 * u)) ** 2));
      const magnetic = smooth((formation - 0.3) / 0.7);
      const edge = (1 - Math.abs(z)) ** 2.6;
      const front = z > 0 ? 1 : 0.14;
      const ripple = reduzido ? 0 : Math.exp(-(((x + 1 - idadePulso * 1.35) / 0.2) ** 2)) * note;
      const thought = mode === 'think' && !reduzido ? (0.5 + 0.5 * Math.sin(x * 9 + y * 7 - t * 3.5)) ** 7 * 0.4 : 0;
      const tw = reduzido ? 0.9 : 0.76 + 0.24 * Math.sin(t * 1.9 + p.p);
      const a = (0.105 + 0.32 * edge + 0.83 * band * magnetic + thought + ripple * 0.9) * front * tw;
      const radius = r * (0.0065 + 0.015 * band * magnetic * (1 - 0.32 * u) + 0.003 * edge) * p.s * Math.sqrt(0.45 + 0.55 * Math.abs(z));
      const drift = reduzido ? 0 : (1 - formation) * r * p.dr;
      let px = cx + x * r + Math.cos(p.da + t * 0.12) * drift;
      let py = cy - y * r + Math.sin(p.da + t * 0.12) * drift;
      const breathe = 1 + (reduzido ? 0 : note * 0.045 * Math.sin(x * 7 - idadePulso * 8));
      px = cx + (px - cx) * breathe;
      py = cy + (py - cy) * breathe;
      const col = rgb(u);
      if (!pequena && !reduzido && band > 0.55 && z > 0 && magnetic > 0.5) {
        ctx.shadowBlur = 7 + energy * 6;
        ctx.shadowColor = `rgba(${col},.75)`;
      } else ctx.shadowBlur = 0;
      dot(px, py, radius, col, a * (0.35 + 0.65 * formation));
    }
    ctx.shadowBlur = 0;
    if (!reduzido) {
      for (let k = 0; k < 4; k++) {
        const phase = (t * 0.21 + k / 4) % 1;
        ctx.beginPath();
        ctx.arc(cx, cy, r * (1 + phase * 0.52), 0, 6.283);
        ctx.strokeStyle = `rgba(151,133,255,${(1 - phase) * (0.035 + energy * 0.075) * formation})`;
        ctx.lineWidth = 0.65;
        ctx.stroke();
      }
      if (note > 0) {
        for (let k = 0; k < 3; k++) {
          const p = idadePulso * 1.1 - k * 0.19;
          if (p > 0 && p < 1.6) {
            ctx.beginPath();
            ctx.arc(cx, cy, r * (0.5 + p), 0, 6.283);
            ctx.strokeStyle = `rgba(${rgb(k / 2)},${note * (1 - p / 1.6) * 0.65})`;
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
        }
      }
      if (celebration > 0) {
        for (const s of sparks) {
          const rr = r * (0.25 + idade * s.v);
          const a = s.a + idade * 0.08;
          const alpha = celebration * Math.sin(Math.min(1, idade * 3) * (Math.PI / 2));
          ctx.shadowBlur = pequena ? 0 : 9;
          ctx.shadowColor = `rgba(${rgb(s.p)},.9)`;
          dot(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, s.s * celebration + 0.3, rgb(s.p), alpha);
        }
      }
      ctx.shadowBlur = 0;
      for (let k = 0; k < 9; k++) {
        const a = k * 2.399 + t * 0.1;
        const tw = (0.5 + 0.5 * Math.sin(t * 1.9 + k * 4)) ** 12 * formation;
        const x = cx + Math.cos(a) * r * 0.98;
        const y = cy + Math.sin(a) * r * 0.98;
        if (tw > 0.04) {
          if (!pequena) halo(x, y, 16, '164,185,255', tw * 0.3);
          dot(x, y, 1 + tw, '220,235,255', tw);
          ctx.beginPath();
          ctx.moveTo(x - 6 * tw, y);
          ctx.lineTo(x + 6 * tw, y);
          ctx.moveTo(x, y - 6 * tw);
          ctx.lineTo(x, y + 6 * tw);
          ctx.strokeStyle = `rgba(218,231,255,${tw * 0.7})`;
          ctx.lineWidth = 0.7;
          ctx.stroke();
        }
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    if (!reduzido && !document.hidden && noEcra) frame = requestAnimationFrame(draw);
  }

  const observar = new IntersectionObserver((entradas) => {
    noEcra = entradas.some((e) => e.isIntersecting);
    if (noEcra && !reduzido && !document.hidden) {
      ultimo = performance.now();
      frame = requestAnimationFrame(draw);
    }
  });
  observar.observe(c);
  const aoVisivel = () => {
    if (document.hidden) return;
    if (reduzido) {
      draw(performance.now());
      return;
    }
    if (noEcra) {
      ultimo = performance.now();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    }
  };
  document.addEventListener('visibilitychange', aoVisivel);

  const aoRedimensionar = () => {
    const caixa = palco();
    if (!caixa || caixa.dataset.transicao === '1') return;
    const assinatura = `${caixa.clientWidth}x${caixa.clientHeight}`;
    const mudou = tamanhoVisto !== '' && assinatura !== tamanhoVisto;
    tamanhoVisto = assinatura;
    medirPalco();
    if (reduzido && mudou) draw(performance.now());
  };
  const redimensionar = new ResizeObserver(aoRedimensionar);
  const caixa = palco();
  if (caixa) redimensionar.observe(caixa);

  const aoMovimento = () => {
    reduzido = movimento.matches;
    cancelAnimationFrame(frame);
    if (reduzido) draw(performance.now());
    else {
      ultimo = performance.now();
      frame = requestAnimationFrame(draw);
    }
  };
  movimento.addEventListener('change', aoMovimento);

  medirPalco();
  tamanhoVisto = caixa ? `${caixa.clientWidth}x${caixa.clientHeight}` : '';
  select('wake', false);
  if (reduzido) draw(performance.now());
  else frame = requestAnimationFrame(draw);

  return {
    setState: (estado: EstadoEsfera) => {
      select(estado, false);
      if (reduzido) draw(performance.now());
    },
    awaken: () => {
      select('wake', false);
      if (reduzido) draw(performance.now());
    },
    playNote: () => {
      if (reduzido) {
        if (mode !== 'music') select('music', false);
        draw(performance.now());
        return;
      }
      select('music', true);
    },
    celebrate: () => {
      if (reduzido) return;
      select('celebrate', false);
    },
    setLight: (v: number) => {
      light = clamp(v, 0, 2);
    },
    setVoz: (v: number) => {
      nivelVoz = v < 0 ? -1 : clamp(v, 0, 1);
    },
    destroy: () => {
      activo = false;
      cancelAnimationFrame(frame);
      observar.disconnect();
      redimensionar.disconnect();
      movimento.removeEventListener('change', aoMovimento);
      document.removeEventListener('visibilitychange', aoVisivel);
    },
  };
}
