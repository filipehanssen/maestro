export type Funcao = 'fundamental' | 'terca' | 'quinta' | 'setima' | 'extensao' | 'neutra';

export interface ErroTradutor {
  codigo: string;
  evento?: number;
  nota?: string;
  mensagem: string;
  sugestao?: string;
}

export interface NotaMotor {
  evento: number;
  t_ms: number;
  dur_ms: number;
  midi: number;
  freq_hz: number;
  vel: number;
  ref: { tecla: number } | { corda: number; casa: number };
}

export interface NotaVisual {
  escrita: string;
  soa_como: string | null;
  midi: number;
  funcao: Funcao;
  tecla?: number;
  corda?: number;
  casa?: number;
}

export interface EventoVisual {
  evento: number;
  t_ms: number;
  dur_ms: number;
  rotulo: string | null;
  notas: NotaVisual[];
}

export interface JanelaTeclado {
  tecla_inicio: number;
  tecla_fim: number;
}

export interface JanelaGuitarra {
  posicao: number;
  casa_inicio: number;
  casa_fim: number;
  mostrar_corda_solta: boolean;
}

export interface VisualTeclado {
  tipo: 'teclado';
  minimapa: { teclas: 88; janela: JanelaTeclado };
  eventos: EventoVisual[];
}

export interface CordaVisual {
  corda: number;
  midi_solta: number;
}

export interface VisualGuitarra {
  tipo: 'guitarra';
  cordas: CordaVisual[];
  trastes: 22;
  minimapa: { trastes: 22; janela: JanelaGuitarra };
  eventos: EventoVisual[];
}

export interface Pacote {
  versao: 1;
  instrumento: string;
  titulo: string | null;
  tempo_bpm: number;
  duracao_total_ms: number;
  motor: { notas: NotaMotor[] };
  visual: VisualTeclado | VisualGuitarra;
  esfera: { pulsos: { t_ms: number; acao: 'playNote' }[]; fim_ms: number };
}

export interface ResultadoOk {
  ok: true;
  resumo: string;
  posicoes: string[];
  avisos: string[];
  pacote: Pacote;
}

export interface ResultadoErro {
  ok: false;
  erros: ErroTradutor[];
}

export type Resultado = ResultadoOk | ResultadoErro;

export interface DescricaoInstrumento {
  id: string;
  nome_pt: string;
  midi_min: number;
  midi_max: number;
  max_notas_grupo: number;
  tipo_visual: 'teclado' | 'guitarra';
  dicas: string[];
}

export interface NotaResolvida {
  escrita: string;
  midi: number;
  freq: number;
  soa_como: string | null;
  corda?: number;
  casa?: number;
}

export interface EventoResolvido {
  numero: number;
  tipo: 'nota' | 'notas' | 'pausa';
  duracao: number;
  rotulo: string | null;
  grau: number | null;
  notas: NotaResolvida[];
}

export interface RefPosicao {
  tecla?: number;
  corda?: number;
  casa?: number;
}

export interface TradutorInstrumento {
  descrever(): DescricaoInstrumento;
  posicionar(
    eventos: EventoResolvido[],
    dicas: { posicao: number | null },
  ): { erros: ErroTradutor[]; refs: (RefPosicao | null)[][] };
  janela(refs: RefPosicao[]): JanelaTeclado | JanelaGuitarra;
}
