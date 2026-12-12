export function escapar(texto: string): string {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function formatar(texto: string): string {
  const linhas = escapar(texto).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').split('\n');
  let html = '';
  let lista = false;
  for (const linha of linhas) {
    const item = /^\s*[-•]\s+(.*)/.exec(linha);
    if (item) {
      if (!lista) {
        html += '<ul>';
        lista = true;
      }
      html += `<li>${item[1]}</li>`;
      continue;
    }
    if (lista) {
      html += '</ul>';
      lista = false;
    }
    if (linha.trim() === '') html += '<br>';
    else html += `<p>${linha}</p>`;
  }
  if (lista) html += '</ul>';
  return html;
}
