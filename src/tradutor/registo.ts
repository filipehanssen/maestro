import { guitarra } from './guitarra.js';
import { teclado } from './teclado.js';
import type { TradutorInstrumento } from './tipos.js';

const instrumentos: TradutorInstrumento[] = [teclado, guitarra];

export function listarInstrumentos(): TradutorInstrumento[] {
  return instrumentos;
}

export function idsInstrumentos(): string[] {
  return instrumentos.map((i) => i.descrever().id);
}

export function obterInstrumento(id: string): TradutorInstrumento | undefined {
  return instrumentos.find((i) => i.descrever().id === id);
}
