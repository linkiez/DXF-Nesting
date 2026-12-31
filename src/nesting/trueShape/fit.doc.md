# trueShape/fit

## Visão geral
Módulo `fit.ts`: escolhe onde cada peça descansa em um item de estoque, deslizando o contorno real até encostar nas peças já colocadas. Substitui o primeiro encaixe pela envoltória convexa, que não deixava peças côncavas se interpenetrarem.

## Responsabilidades
- `fitVariants`: orientações distintas de uma peça (rotações que desenham o mesmo contorno contam uma vez), com o contorno reduzido para a busca.
- `SheetFit`: peças colocadas em um item, obstáculos (peças, furos do estoque e zonas de exclusão) e a busca do próximo lugar.
- Juntar as peças em uma ponta do lado maior do item, para sobrar um único retalho.

## Entradas / Saídas
- Entradas: item de estoque, folgas de borda e entre peças, peças fixas e as orientações da peça a colocar.
- Saídas: `FitCandidate` (orientação, posição e contorno completo) ou `null` quando não cabe ou o orçamento acabou.

## Fluxo principal
1. Para cada orientação e cada linha aberta (borda ou fim de uma peça colocada), acha o lugar livre mais baixo ao longo do lado maior.
2. Assenta a peça deslizando nos dois eixos até não se mover mais (no máximo `MAX_SETTLE_PASSES`).
3. Confirma o lugar com o contorno completo: dentro do item e à folga exigida de tudo (`isWithinBounds` e `isSeparatedFromAll`).
4. Entre os lugares confirmados, fica o que a política (`front` ou `origin`) classifica primeiro.

## Erros
- Não lança exceção. A busca usa o contorno reduzido com folga extra igual à tolerância (`SLIDE_TOLERANCE`), então o resultado nunca fica abaixo da folga pedida.

## Exemplos
Cobertura em `test/unit/nesting/trueShapeInterlock.test.ts` e `test/unit/nesting/trueShape*.test.ts`.

## Dependências
- `./slide`, `./bounds`, `./separation`, `./candidates`, `src/nesting/polygonUtils.ts`, `src/nesting/config.ts`.
