# Maestro

O Maestro é o início de uma inteligência artificial musical orientadora concebida para ensinar música através da demonstração direta no instrumento.

## Visão

O Maestro é o início de uma IA musical orientadora com função avançada. A sua proposta central é ensinar música manifestando-se no instrumento e orientar pelo instrumento.

O projeto tem três estágios a alcançar — atualmente, o Maestro encontra-se antes da Fase 1:

- **Fase 1:** o Maestro comunica e mostra, fazendo o «download» da informação por caminhos direcionados, ainda mais robotizado por estar em ajuste.
- **Fase 2:** o Maestro passa a escutar e a avaliar.
- **Fase 3:** o Maestro reúne as duas funções — informar/orientar e receber/avaliar — e ganha autonomia para recolher informações e julgá-las livremente.

## O que já funciona hoje

- **Conversa por texto e voz:** diálogo em tempo real com resposta falada, ditado por microfone e controlo imediato de interrupção de voz e som.
- **Demonstração no instrumento:** ferramenta de execução musical ligada a tradutores dedicados para **teclado musical** e **guitarra**, permitindo ao Maestro explicar um conceito e demonstrá-lo imediatamente no instrumento.
- **Interface multilíngue (PT-PT / EN):** português de Portugal como idioma padrão, com alternância direta para inglês.
- **Painel de administração editável (`/admin`):** área protegida por palavra-passe para gerir contexto, regras de ensino, capacidades de execução, repertório e parâmetros operacionais, com histórico de versões, recuperação e efeito imediato sem reiniciar o servidor.
- **Arquitetura de contexto sob demanda:** separação entre identidade pedagógica, índice leve de assuntos e consulta dinâmica de repertório, acompanhada por bateria de testes automatizados.

## Administração e afinação

O Maestro inclui uma área administradora (`/admin`), protegida por palavra-passe, onde a sua consciência é manipulada manualmente. Este espaço serve para ajustar contexto, regras de ensino, capacidades de execução, repertório e parâmetros operacionais, realizar testes e compreender como o Maestro está a funcionar e a reagir — com histórico de versões, recuperação e aplicação imediata sem reiniciar o servidor.

## Porquê o Grok

O Maestro é construído com o ecossistema Grok de ponta a ponta. O motor conversacional, o raciocínio pedagógico em tempo real e a voz são alimentados pela API do Grok, integrados com ferramentas próprias que traduzem instruções musicais em execução direta no teclado musical e na guitarra. O próprio ciclo de engenharia, arquitetura e evolução da aplicação é desenvolvido com o Grok Build.

## Execução local

1. Na pasta `maestro`, instala as dependências:

```bash
npm install
```

2. Cria o ficheiro `.env` a partir do exemplo e define `XAI_API_KEY` (opcionalmente `XAI_MODEL`, recomendado `grok-4.7`, e `XAI_VOICE`):

```bash
cp .env.example .env
```

3. Inicia o servidor local e abre `http://localhost:5173`:

```bash
npm run dev
```

4. Para executar a bateria de testes:

```bash
npm test
```

*Nota de segurança: não incluas o ficheiro `.env` nem ficheiros de palavras-passe em commits ou partilhas; a chave da API permanece exclusivamente no servidor local.*

## Autor

Filipe Hanssen é músico e professor de música. Criou e está a desenvolver o Maestro com o intuito de o apoiar nas suas aulas e de o disponibilizar aos seus alunos e futuros alunos.
