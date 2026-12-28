# Primeiro Lance: Instrutor

Partidas contra robôs com um instrutor ao lado. Um único HTML, com o Stockfish embutido, que funciona sem internet.

```text
npm run instrutor        # gera instrutor/dist/Primeiro-Lance-Instrutor.html
npm run test:instrutor   # testes das explicações, com o mesmo motor
```

## Como o instrutor decide o que dizer

1. O Stockfish analisa a posição (quatro candidatos) e a mesma posição com a vez trocada: o que o adversário faria se pudesse jogar de novo é a ameaça, ou o plano, dele.
2. `src/tatica.js` lê o tabuleiro: trocas, peças sem defesa, ataques duplos, cravadas, colunas, peões passados, segurança do rei.
3. `src/instrutor.js` escreve em português só o que foi verificado nesses dois passos e associa cada motivo à pergunta que levaria o aluno a encontrar o lance.

Os lances são classificados pela queda na chance de vitória (curva pública do Lichess): até 5 pontos é bom, até 10 imprecisão, até 20 erro, acima disso erro grave.

## Arquivos

- `src/app.js`, `index.html`, `estilo.css`: interface, revisão, treino dos erros e progresso.
- `src/aberturas.js`: aberturas e a ideia de cada lado.
- `src/robos.js`: os seis adversários.
- `src/som.js`: o som das peças.
- `src/voz.js`: leitura em voz alta; escreve lances e casas por extenso e controla as duas vozes, a neural e a do sistema (reserva).
- `src/leitor.js`: Web Worker da voz neural masculina (Piper `cadu`), que roda no próprio aparelho.
- `voz/preparar.py`: baixa, confere e prepara os arquivos da voz em `dist/voz/` (cerca de 59 MB, não versionados). Rode antes da montagem: `pip install onnx && python instrutor/voz/preparar.py && npm run instrutor`. A página só os baixa quando a voz é ligada e depois os guarda no navegador. Sem eles, ou ao abrir o HTML direto do disco, a leitura usa a voz do sistema.
- `src/motor.js`: protocolo UCI com o Stockfish em um Web Worker.

## Limites

- Os níveis dos robôs estão em ordem de força, mas não equivalem a um Elo medido.
- As explicações seguem regras; em posições muito posicionais podem ser mais curtas do que as de um treinador.
- "Pergunte ao instrutor" (conversa livre) só aparece quando a página é aberta no claude.ai.
- Partida, erros e progresso ficam no navegador e não passam de um aparelho para outro.
