# contourActions

## Visão geral

Gera as perfurações e os movimentos de um contorno: perfuração, entrada, corte, sobrecorte e saída.

## Regras

A perfuração fica na ponta livre da entrada, na sobra. Com `tabs.style: "gap"`, o contorno é dividido em trechos e cada trecho tem perfuração própria; o que fica entre eles não é cortado. A perfuração leva `kerfSide`, calculado pelo sentido do corte, e os valores de processo do contorno.
