# Melhoria de reconexão: testes (05/12/2026)

Origem: a bateria de 3 horas de 04/12 ([2026-12-05-bateria-voz-3h.md](2026-12-05-bateria-voz-3h.md)). As 4 quedas de internet simuladas reconectaram em 2,6 a 4,1 s. Na queda de 20 s do iPad a voz ficou em 6/7 até ele entrar de novo: a tolerância do servidor era de 12 s, então ele foi dado como "saiu" e os colegas fecharam o áudio dele.

## O que mudou

| Onde | Antes | Agora |
|---|---|---|
| Tolerância de queda no servidor | 12 s | 45 s: quem volta dentro desse tempo continua na mesa, na cadeira e na voz |
| Espera entre tentativas do cliente | 1 s, dobrando até 5 s | 0,4 s, até no máximo 2,5 s |
| Internet voltou (evento `online`) / app voltou para a frente | esperava a próxima tentativa | reconecta na hora; se o socket parece ligado, confere com um eco e refaz a conexão se não houver resposta em 3 s |
| Aviso "Conexão perdida" | na hora | só se não voltar em 4 s |
| Batimento (ping) | 25 s + 20 s | igual (veja abaixo) |

## Resultados (partida simulada de 14 min, 7 jogadores + Mestre, voz ligada)

**Rodada 1** (com um batimento mais curto, 10 s + 15 s):
- Reconexão: 2,3 / 0,65 / 1,0 / 0,63 s.
- Na queda de 20 s do iPad a voz ficou **7/7** (antes 6/7).
- Porém o iPhone SE, com a tela travada por uma janela de projeção do token, caiu 2 vezes por "ping timeout" sem a internet ter caído. **O batimento mais curto foi revertido para o padrão.**

**Rodada 2** (batimento padrão, versão final):
- Reconexão nas 4 quedas: **0,55 / 0,63 / 0,56 / 0,55 s** (antes 2,6–4,1 s).
- Nenhuma queda espontânea. Jogadores online vistos pelo Mestre: 7 em todas as medições. Erros no console: 0.
- Nesta rodada o iPad não entrou na voz: o tutorial ficou por cima do botão no início, um problema do harness. Por isso a continuidade da voz na queda de 20 s foi confirmada só na rodada 1. A lógica de tolerância é a mesma nas duas rodadas.
- Falhas restantes: toques sem resposta depois do "trocar de app", uma limitação conhecida do harness.

## Observação para depois

Na rodada 1, no iPhone SE, uma janela de projeção do token (`div.tok-proj`) ficou aberta cobrindo a tela por cerca de 1 minuto. Vale investigar se segurar o próprio token abre a projeção sem querer no celular.
