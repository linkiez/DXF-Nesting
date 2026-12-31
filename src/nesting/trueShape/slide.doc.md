# trueShape/slide

## Visão geral
Módulo `slide.ts`: deslizamento exato de um contorno ao longo de um eixo, usado pelo encaixe por contorno real para encostar as peças umas nas outras.

## Responsabilidades
- Converter contornos para o formato de busca (`toSlideRing`) e reduzir os pontos das curvas dentro de uma tolerância (`simplifyRing`).
- Calcular os trechos de deslocamento em que o contorno móvel ficaria a menos da folga de um obstáculo: canto contra lado (lado engrossado pela folga) e lado cruzando lado.
- `lowestFreeShift`: menor deslocamento livre de uma coluna, inclusive debaixo de um ressalto de outra peça.
- `slideDistance`: quanto o contorno, livre onde está, ainda desce até encostar.

## Entradas / Saídas
- Entradas: contorno móvel, sua origem, obstáculos (`SlideObstacle`: contorno, folga e se é oco) e o limite do deslocamento.
- Saídas: um deslocamento em milímetros (ou `null` quando a coluna não tem lugar livre); sem I/O e sem relógio.

## Fluxo principal
1. Descarta pelos retângulos envolventes os obstáculos fora de alcance.
2. Junta os trechos bloqueados de todos os obstáculos e os percorre em ordem.
3. Confere se o contorno não ficou inteiro dentro de um obstáculo maciço (ou em volta dele); nesse caso segue para depois do próximo trecho.

## Erros
- Não lança exceção. Contatos que só se tocam não contam como bloqueio (`LANDING_SLACK` afasta o ponto de parada em 1e-6 mm).

## Exemplos
Cobertura em `test/unit/nesting/trueShapeSlide.test.ts`.

## Dependências
- `src/nesting/types.ts`.
