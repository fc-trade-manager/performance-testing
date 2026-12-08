# FC Trade Manager — Testes de Performance

[English](README.md) | **Português (BR)**

![k6](https://img.shields.io/badge/k6-load%20testing-7D64FF?logo=k6&logoColor=white)
[![qa](https://github.com/fc-trade-manager/environment/actions/workflows/qa.yml/badge.svg)](https://github.com/fc-trade-manager/environment/actions/workflows/qa.yml)

**Testes de performance** da API do [FC Trade Manager](https://github.com/fc-trade-manager/backend), escritos com **k6**. Mostram que a API aguenta o uso esperado de uma demo de portfólio e encontram os pontos que degradam primeiro. Seguem a parte de performance do [plano de testes](https://github.com/fc-trade-manager/docs).

> **Projeto de fã não oficial.** Não é afiliado, endossado nem conectado à Electronic Arts. Todos os dados usados nos testes são fictícios.
>
> **Nunca rode estes testes contra produção.** Use o ambiente efêmero com dados da demo.

---

## Sumário

- [Cenários](#cenários)
- [Estrutura do repositório](#estrutura-do-repositório)
- [Pré-requisitos](#pré-requisitos)
- [Rodando os testes](#rodando-os-testes)
- [Metas](#metas)
- [Variáveis de ambiente](#variáveis-de-ambiente)
- [Relatórios](#relatórios)
- [Como a suíte funciona](#como-a-suíte-funciona)
- [Limitações conhecidas](#limitações-conhecidas)
- [Integração contínua](#integração-contínua)
- [Repositórios relacionados](#repositórios-relacionados)

---

## Cenários

| ID | Perfil | Observações |
| --- | --- | --- |
| PF-01 | Smoke: 1 VU por 1 min, leituras e escritas; login e cadastro em cenário curto | Zero falhas |
| PF-02 | Carga do catálogo: 0→50 VUs em 2 min, 5 min estáveis | Tag `variant`: page, deep-page, filter, search |
| PF-03 | Mix autenticado: 50 VUs por 10 min — 60% watchlist e histórico, 25% trades e dashboard, 10% preço, 5% alertas | Sondas: usuário com 500 trades e carta com 10.000 snapshots |
| PF-04 | Estresse e pico: rampa até 200 VUs; pico 0→150 em 10 s; recuperação | Os limites do estresse e do pico só reportam; o da recuperação reprova a execução |
| PF-05 | Ciclo de alertas: 50 usuários × 20 cartas = 1.000 itens de watchlist; os preços cruzam as metas | Atraso máx. ≤ intervalo do serviço + 5 s; sem alerta faltando ou duplicado; sonda de saúde da API |

## Estrutura do repositório

```text
performance-testing/
├── run.js                    # ponto de entrada único (SCENARIO=...)
├── scenarios/                # prep, pf01 ... pf05
├── helpers/                  # http, session (renovação de token), users, catalog, mix
├── config/thresholds.js      # limites por rota do plano de testes
├── scripts/seed-perf-volume.sql
└── reports/                  # saída em JSON e HTML
```

## Pré-requisitos

- [k6](https://k6.io) (`winget install k6`).
- O ambiente do repositório [environment](https://github.com/fc-trade-manager/environment), em **modo de teste**:

```bash
docker compose -f docker-compose.yml -f docker-compose.test.yml up -d --build --wait
```

  O modo de teste desliga a simulação de preços e deixa o intervalo de alertas em 5 segundos. O PF-05 lê `ALERT_INTERVAL_SEC` (padrão 5), que precisa ser igual ao da API.
- O catálogo de cartas e o histórico de preços carregados (veja o README do environment).

## Rodando os testes

```powershell
# 1) Cria (ou confere) os 200 usuários do pool e o usuário pesado. Idempotente.
k6 run -e BASE_URL=http://localhost:5041 -e SCENARIO=PREP run.js

# 2) Volume: 10.000 snapshots na carta cards-030, 20 itens de watchlist e 50 trades por usuário, 500 trades no pesado
Get-Content scripts/seed-perf-volume.sql -Raw | docker exec -i fc-trade-manager-db-1 psql -U postgres -d fctrademanager -v tag=perf -v hot_ref=cards-030

# 3) Cenários (a carta quente é localizada por ExternalRef; não precisa copiar GUID)
k6 run -e BASE_URL=http://localhost:5041 -e SCENARIO=PF-01 run.js
k6 run -e BASE_URL=http://localhost:5041 -e SCENARIO=PF-02 run.js
k6 run -e BASE_URL=http://localhost:5041 -e SCENARIO=PF-03 run.js
k6 run -e BASE_URL=http://localhost:5041 -e SCENARIO=PF-04 run.js
k6 run -e BASE_URL=http://localhost:5041 -e SCENARIO=PF-05 run.js
```

PF-01, PF-02 e PF-05 não dependem do `PREP` nem do SQL (PF-01 e PF-05 criam usuários únicos a cada execução). PF-03 e PF-04 precisam dos passos 1 e 2.

Se o `psql` rejeitar o arquivo enviado pelo pipe no seu shell, rode-o em um prompt Bash com `< scripts/seed-perf-volume.sql`. A consulta final do script imprime uma conferência dos totais: 200 usuários, 4.000 itens de watchlist, 10.000 trades, 500 trades do pesado e pelo menos 10.000 snapshots na carta quente.

## Metas

| Métrica | Meta |
| --- | --- |
| p95 de `GET /api/cards` | < 300 ms |
| p95 de leituras autenticadas | < 500 ms |
| p95 de escritas (preço, trade, watchlist) | < 600 ms |
| p95 de login e cadastro | < 1.000 ms (BCrypt é caro de propósito) |
| Taxa de erros HTTP | < 1% |
| Checks do k6 | > 99% |

Os limites ficam por rota em `config/thresholds.js` e podem ser trocados (`-e T_READ=700`). Estão sujeitos a ajuste depois do primeiro baseline.

## Variáveis de ambiente

| Variável | Padrão | Observação |
| --- | --- | --- |
| `SCENARIO` | `PF-01` | `PREP`, `PF-01` ... `PF-05` |
| `BASE_URL` | `http://localhost:5041` | API |
| `USERS` | `200` | Tamanho do pool (o PF-04 usa pelo menos 200) |
| `POOL_TAG` | `perf` | Nome do pool; use o mesmo valor no SQL (`-v tag=`) |
| `HOT_CARD_REF` / `HOT_CARD_ID` | `cards-030` / não definida | Carta com 10.000 snapshots |
| `ALERT_INTERVAL_SEC` | `5` | PF-05; deve ser igual a `PriceAlert__CheckIntervalSeconds` |
| `ALERT_USERS` / `ALERT_CARDS` | `50` / `20` | PF-05 (usuários × cartas = itens de watchlist) |
| `T_CATALOG` / `T_READ` / `T_WRITE` / `T_AUTH` | `300` / `500` / `600` / `1000` | Limites de p95 em ms |

## Relatórios

`reports/<cenário>-summary.json` e `reports/<cenário>-report.html` são gerados no fim de cada execução. Para acompanhar ao vivo e exportar o painel:

```powershell
$env:K6_WEB_DASHBOARD="true"; $env:K6_WEB_DASHBOARD_EXPORT="reports/PF-04-dashboard.html"
```

![report](docs/img/report.png)

## Como a suíte funciona

- **Tags por rota.** A tag `name` é a rota sem ids (`GET /api/watchlist`), então os limites são por rota e não só globais. As requisições do setup usam nomes `setup ...` e ficam fora dos limites.
- **Pool de usuários.** O `PREP` cria `k6_<tag>_u1 ... u200@perf.local` e `k6_<tag>_heavy@perf.local`. Os cenários fazem login neles no `setup()` e renovam o token de 15 min quando está perto de expirar. Tokens nunca são gravados.
- **Volume por SQL.** O SQL é idempotente: não duplica snapshots, itens de watchlist nem trades quando roda de novo.
- **Sem alertas no mix.** As metas da watchlist ficam fora da faixa de preços (compra 300+, venda 14M+) e os preços escritos pelo PF-03 e PF-04 ficam entre 45.000 e 55.000, então o mix não gera alertas. O ciclo de alertas é medido no PF-05.
- **PF-05 é repetível.** Antes de cada execução ele coloca o preço acima da meta de compra e depois o faz cruzar.

## Limitações conhecidas

- Não rode dois cenários ao mesmo tempo no mesmo banco: os preços são globais.
- Os usuários do pool são contas fixas, uma exceção à regra de "nada de contas fixas" dos testes funcionais, para permitir o SQL de volume.
- Na pipeline de CI os cenários rodam em um runner compartilhado de 2 vCPUs do GitHub, junto com a API e o banco. PF-01, PF-02, PF-03 e PF-05 rodam lá; o PF-04 (estresse) não, porque o runner seria o gargalo. Se algum limite foi afrouxado para o runner (`T_READ`, `T_WRITE`), os valores estão no job `perf` do workflow `qa`.

## Integração contínua

Esta suíte roda no workflow `qa` do repositório [environment](https://github.com/fc-trade-manager/environment#integração-contínua-pipeline-de-qa), contra um stack novo em modo de teste a cada execução. Veja o README dele para saber como disparar e onde ficam os relatórios.

## Repositórios relacionados

[backend](https://github.com/fc-trade-manager/backend) · [frontend](https://github.com/fc-trade-manager/frontend) · [environment](https://github.com/fc-trade-manager/environment) · [docs](https://github.com/fc-trade-manager/docs) · [api-testing](https://github.com/fc-trade-manager/api-testing) · [e2e-testing](https://github.com/fc-trade-manager/e2e-testing)
