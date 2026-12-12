import type { NotaMotor } from '../tradutor/tipos.js';
import { PARCIAIS_PIANO, gerarKarplus } from './karplus.js';

interface VozActiva {
  ganhos: GainNode[];
  fontes: AudioScheduledSourceNode[];
}

export function criarMotor() {
  let ctx: AudioContext | null = null;
  let destino: DynamicsCompressorNode | null = null;
  let activas: VozActiva[] = [];
  let voz: AudioBufferSourceNode | null = null;
  let semente = 3;

  async function preparar(): Promise<AudioContext> {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = 'playback';
    if (!ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new Ctx();
      destino = ctx.createDynamicsCompressor();
      destino.threshold.value = -14;
      destino.knee.value = 12;
      destino.ratio.value = 4;
      destino.attack.value = 0.004;
      destino.release.value = 0.18;
      destino.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') await ctx.resume();
    const silencio = ctx.createBuffer(1, 1, ctx.sampleRate);
    const ping = ctx.createBufferSource();
    ping.buffer = silencio;
    ping.connect(ctx.destination);
    ping.start();
    return ctx;
  }

  function pararFontes(lista: VozActiva[], quando: number) {
    for (const vozNota of lista) {
      for (const g of vozNota.ganhos) {
        const valor = Math.max(0.0001, g.gain.value || 0.0001);
        g.gain.cancelScheduledValues(quando);
        g.gain.setValueAtTime(valor, quando);
        g.gain.exponentialRampToValueAtTime(0.0001, quando + 0.04);
      }
      for (const f of vozNota.fontes) {
        try {
          f.stop(quando + 0.05);
        } catch {
          /* já parou */
        }
      }
    }
  }

  function tocar(notas: NotaMotor[], instrumento: string): number {
    if (!ctx || !destino) throw new Error('AudioContext ainda não preparado');
    const agora = ctx.currentTime;
    pararFontes(activas, agora);
    activas = [];
    const inicio = agora + 0.05;
    const grupos = new Map<number, NotaMotor[]>();
    for (const nota of notas) {
      const lista = grupos.get(nota.t_ms) ?? [];
      lista.push(nota);
      grupos.set(nota.t_ms, lista);
    }
    for (const nota of notas) {
      const n = grupos.get(nota.t_ms)?.length ?? 1;
      const ganhoNota = (nota.vel / Math.sqrt(n)) * (instrumento === 'guitarra' ? 0.9 : 0.55);
      const t0 = inicio + nota.t_ms / 1000;
      const dur = Math.max(0.05, nota.dur_ms / 1000);
      if (instrumento === 'guitarra') activas.push(corda(ctx, destino, nota.freq_hz, t0, dur, ganhoNota));
      else activas.push(piano(ctx, destino, nota.freq_hz, t0, dur, ganhoNota));
    }
    return inicio;
  }

  function piano(audio: AudioContext, dest: AudioNode, freq: number, t0: number, dur: number, ganho: number): VozActiva {
    const ganhos: GainNode[] = [];
    const fontes: AudioScheduledSourceNode[] = [];
    const mestre = audio.createGain();
    mestre.gain.value = 1;
    mestre.connect(dest);
    ganhos.push(mestre);
    PARCIAIS_PIANO.forEach((parcial, i) => {
      const osc = audio.createOscillator();
      osc.type = 'sine';
      const esticada = i === 0 ? 1 : 1 + 0.00015 * parcial.razao * parcial.razao;
      osc.frequency.value = freq * parcial.razao * esticada;
      const g = audio.createGain();
      const pico = Math.max(0.0002, ganho * parcial.amplitude);
      const fim = t0 + dur;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(pico, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0001, pico * Math.exp(-dur / parcial.decaimento)), fim);
      g.gain.exponentialRampToValueAtTime(0.0001, fim + 0.25);
      osc.connect(g);
      g.connect(mestre);
      osc.start(t0);
      osc.stop(fim + 0.28);
      ganhos.push(g);
      fontes.push(osc);
    });
    const martelo = audio.createBuffer(1, Math.floor(audio.sampleRate * 0.03), audio.sampleRate);
    const dados = martelo.getChannelData(0);
    for (let i = 0; i < dados.length; i++) dados[i] = (Math.random() * 2 - 1) * Math.exp(-i / (audio.sampleRate * 0.008));
    const ruido = audio.createBufferSource();
    ruido.buffer = martelo;
    const filtro = audio.createBiquadFilter();
    filtro.type = 'highpass';
    filtro.frequency.value = 1800;
    const gRuido = audio.createGain();
    gRuido.gain.setValueAtTime(ganho * 0.04, t0);
    gRuido.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.03);
    ruido.connect(filtro);
    filtro.connect(gRuido);
    gRuido.connect(mestre);
    ruido.start(t0);
    ruido.stop(t0 + 0.04);
    fontes.push(ruido);
    ganhos.push(gRuido);
    return { ganhos, fontes };
  }

  function corda(audio: AudioContext, dest: AudioNode, freq: number, t0: number, dur: number, ganho: number): VozActiva {
    const segundos = Math.min(6, dur + 2.2);
    const amostras = gerarKarplus(freq, audio.sampleRate, segundos, semente++);
    const buffer = audio.createBuffer(1, amostras.length, audio.sampleRate);
    buffer.getChannelData(0).set(amostras);
    const fonte = audio.createBufferSource();
    fonte.buffer = buffer;
    const g = audio.createGain();
    g.gain.setValueAtTime(ganho, t0);
    g.gain.setValueAtTime(ganho, t0 + segundos - 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + segundos);
    fonte.connect(g);
    g.connect(dest);
    fonte.start(t0);
    fonte.stop(t0 + segundos + 0.02);
    return { ganhos: [g], fontes: [fonte] };
  }

  function parar() {
    if (!ctx) return;
    pararFontes(activas, ctx.currentTime);
    activas = [];
    pararVoz();
  }

  async function tocarBuffer(buffer: AudioBuffer): Promise<void> {
    const audio = await preparar();
    pararVoz();
    const fonte = audio.createBufferSource();
    fonte.buffer = buffer;
    const g = audio.createGain();
    g.gain.value = 0.9;
    fonte.connect(g);
    g.connect(destino ?? audio.destination);
    voz = fonte;
    await new Promise<void>((resolver) => {
      fonte.onended = () => resolver();
      fonte.start();
    });
  }

  function pararVoz() {
    if (!voz || !ctx) return;
    try {
      voz.stop();
    } catch {
      /* já parou */
    }
    voz = null;
  }

  function relogio() {
    return {
      ctx,
      agora: ctx?.currentTime ?? 0,
      latencia: ctx?.outputLatency ?? 0,
    };
  }

  return { preparar, tocar, parar, tocarBuffer, pararVoz, relogio };
}

export type MotorSom = ReturnType<typeof criarMotor>;
