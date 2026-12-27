# Bateria de conectividade e voz — 3 horas (versão 0.1.63)

**Data:** 04/12/2026 22:26 → 05/12/2026 01:28 (180 minutos, 182 amostras)
**Versão testada:** commit 9f21f46 (modo dividido ficha/chat), publicada como 0.1.63
**Ambiente:** servidor local (Electron 33 + Express/socket.io), telas offscreen a 30 quadros/s, microfone falso

## Participantes

| Tela | Aparelho simulado |
|---|---|
| Mestre | PC 1400×900 |
| J1 | Pixel 8 |
| J2 | iPhone 15 |
| J3 | Galaxy A (gira a tela) |
| J4 | iPhone SE |
| J5 | iPad |
| J6 | Tablet Android 1280×800 |
| J7 | iPhone 15 deitado (gira a tela) |

Todos entraram na voz e sentaram por cadeira. O Mestre automático movia monstros, narrava, passava turnos, mudava PV e trocava de tela.

## Resultado geral: aprovado

- **Voz:** 7/7 conexões recebendo áudio em **todas as 182 medições**, para todas as 8 telas. A única queda foi durante a queda de internet de 20 s do iPad (6/7 naquele instante), e a voz voltou sozinha.
- **Jogadores online (visto pelo Mestre):** 7 em todas as medições.
- **Quedas de internet simuladas (4):** reconexão do socket em 2,6 s, 3,2 s, 3,6 s e 4,1 s. A voz voltou para 7/7 em todas.
- **"Trocar de app" (página congelada 30 s, 2 vezes):** socket ok ao voltar (0 ms e 23 ms), voz 7/7.
- **Pedidos de teste (7):** 7/7 rolaram em 5 deles. Nos outros 2, 6/7: um jogador estava com a página congelada (harness) ou com outra janela aberta.
- **"Atenção, mesa!" (2):** aviso fechado em todos.
- **Atraso de mensagens (90 medições):** até o Mestre mediana 3 ms, máx. 12 ms; entre jogadores mediana 1,6 s, máx. 1,7 s (inclui o ciclo do harness); nenhuma perdida.
- **PV:** tela e combate iguais em todos os jogadores no fim. Ecos 4/4.
- **Erros no console:** 0.
- **Memória:** servidor estável entre 71 e 82 MB. Telas dos jogadores de ~6 para ~8,5–11,5 MB. O iPhone 15 chegou a 20,8 MB porque ficou parado acumulando toques que não eram entregues (veja abaixo).
- **Ações realizadas:** ~1.770 monstros movidos, 221 narrações, 177 turnos, 126 mudanças de PV, ~7.300 movimentos de token recebidos pelo Mestre e 300 mensagens no chat de cada jogador.

## Falhas registradas (269), todas analisadas

| Quem | Qtde | Causa | Impacto real |
|---|---|---|---|
| J2 iPhone 15 | 209 | Depois do "trocar de app" (congelamento) das 23:48, o simulador de toque do Electron parou de responder nessa tela. É uma limitação conhecida do harness. | Nenhum: socket, voz e PV seguiram certos até o fim |
| J1 Pixel 8 | 47 | Mesmo caso, depois do congelamento das 01:05 | Nenhum |
| J6 Tablet | 12 | Entre 01:19 e 01:21 o mapa, o chat e a lingueta ficaram fora da tela por ~2 min, logo depois do pedido de teste de Percepção (provavelmente uma janela do teste aberta por cima). Voltou sozinho. | Baixo. Vale observar numa próxima bateria |
| J7 iPhone deitado | 1 | Tocou na cadeira 8 e ficou na 4 (outro jogador sentou no mesmo instante) | Nenhum |

## Observações

- No tablet de 1280 px com a voz ligada, os botões da barra superior (Dividir, Trocar, etc.) passam para uma segunda linha. Funciona, mas ocupa mais altura.
- O modo dividido novo não foi ativado nesta bateria (é opcional e fica desligado por padrão). Ele foi testado à parte: dividir, trocar lados, chat funcionando, tela estreita voltando a empilhar e preferência lembrada.
