# planGuillotineCuts

## Visão geral

Organiza retângulos para a guilhotina e dá os cortes na ordem de execução.

## Regras

Todo corte atravessa o pedaço de ponta a ponta. São tentadas nove políticas e fica a de maior aproveitamento; o resultado é determinístico. Peça que não cabe no comprimento máximo aparece em `unplaced`.
