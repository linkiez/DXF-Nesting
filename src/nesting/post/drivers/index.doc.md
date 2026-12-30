# drivers

## Visão geral

Um driver por modelo de máquina (Abstract Factory): processador, configuração inicial, valores críticos e parâmetros.

## Regras

Máquina nova: criar um arquivo `<maquina>Driver.ts` e chamar `registerMachineDriver`. O registro recusa identificador repetido e configuração que não é do processador. O teste de contrato percorre todos os drivers.
