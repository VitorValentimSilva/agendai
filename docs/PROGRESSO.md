# Progresso do Agendaí

[English](PROGRESS.md) | **Português**

Arquivo vivo: o que já foi feito e o que falta. Atualizado ao fim de cada fase.

## Fase 1 — Estrutura + API ✅
- [x] Estrutura do repositório (`apps/api`, `apps/web`, `docker-compose.yml`, `docs/`)
- [x] Prisma (PostgreSQL) com todos os modelos: Business, User, Professional, Service,
      ProfessionalService, WorkingHours, TimeOff, Customer, Appointment
- [x] Migration SQL com `btree_gist` + exclusion constraint (sem agendamento duplo)
- [x] Motor de disponibilidade puro (`availability.engine.ts`) com testes unitários
- [x] Endpoints públicos: negócio, serviços, profissionais, disponibilidade (dia e dias do mês),
      criar agendamento, ver/cancelar/remarcar por token, `.ics`
- [x] Auth do painel (bcryptjs + JWT em cookie httpOnly) com papéis OWNER/PROFESSIONAL
- [x] Painel: dashboard, agenda, agendamento manual, status, serviços, profissionais,
      expediente, bloqueios, clientes, configurações
- [x] Seed idempotente + `/internal/reset-demo` + cron da Vercel
- [x] Swagger em `/docs` (assets por CDN) e `/openapi.json`
- [x] Testes: unitários (motor, status, .ics) e e2e (fluxo, permissões, concorrência 10×)

## Fase 2 — Site público ✅
- [x] Next.js 16 + Tailwind 4 + shadcn/ui (componentes escritos no padrão shadcn), tema escuro com dourado
- [x] Tipos da API gerados do OpenAPI (`npm run gen:api`) + client `openapi-fetch`; rewrite `/api/*`
- [x] Página do negócio, stepper de agendamento (5 etapas), sucesso (.ics, Google Agenda), "Meu agendamento"
      (cancelar/remarcar), estados de carregamento/vazio/erro, mobile-first

## Fase 3 — Painel ✅
- [x] `src/proxy.ts` (Next 16) protege `/admin/*`; login com caixa "Acesso de demonstração"
- [x] Layout com sidebar (Sheet no celular), tema claro/escuro, menu por papel
- [x] Dashboard: métricas, gráfico de 30 dias (Chart/Recharts), serviços mais vendidos, próximos
- [x] Agenda dia (colunas por profissional) e semana, bloqueios, linha do "agora", detalhes com
      confirmar/concluir/faltou/cancelar e "Lembrar no WhatsApp", agendamento manual
- [x] Serviços, Profissionais (expediente multi-intervalo + bloqueios), Clientes (busca, histórico,
      observações), Configurações + feriados (só OWNER)

## Fase 4 — Acabamento ✅
- [x] Prints 375px/1440px em `docs/screenshots` (`npm run screenshots`), revisados e corrigidos
      (estouro horizontal no mobile, cabeçalho do gráfico, contraste do "fora do expediente")
- [x] E2E pelo navegador (`npm run e2e:browser`): agenda pelo site e confere na API e na agenda do painel
- [x] README completo, CLAUDE.md, guia de deploy (Vercel + Neon)

## v2 — melhorias ✅
- [x] Auditoria de segurança: headers, proteção CSRF por origem, IP real via PROXY_SECRET, cliente não sobrescrito,
      dashboard do PROFESSIONAL, tokens de terceiros cifrados, 500 em reservas simultâneas (deadlock) corrigido
- [x] Multiempresa (subdomínio + /n/slug) e cadastro self-service (/cadastro)
- [x] Lembrete automático por WhatsApp (Cloud API) com confirmação por resposta 1/2
- [x] Pix Mercado Pago (sinal ou total) com webhook assinado e expiração
- [x] Fila de espera com aviso quando um horário é liberado
- [x] Relatórios com comissões, CSV, feed iCal e Google Calendar
- [x] Testes: 58 unitários + 44 e2e; prints atualizados

## Revisão de tech lead ✅
- [x] Sessão: JWT com `audience` (o `state` do Google não vale como sessão) e usuário/papel relidos do banco a cada request
- [x] Pix simulado só na demo ou com `ALLOW_SIMULATIONS=true`; negócio real precisa do token do Mercado Pago
- [x] Concorrência: Pix pago × expiração, lembretes cron × manual, fila de espera, mudança de status e
      remarcação simultânea — todas as transições agora são condicionais (sem eventos duplicados)
- [x] Remarcação pelo link: disponibilidade pelo token (independe do subdomínio), `maxAdvanceDays` real,
      mantém CONFIRMED/pago
- [x] PROFESSIONAL não vê e-mails/comissão dos colegas; agenda limitada a 62 dias por consulta
- [x] Testes: 58 unitários + 52 e2e (`test/review.e2e-spec.ts`)

## v3 — limitações resolvidas ✅
- [x] Rate limit distribuído (Upstash Redis via REST, fallback em memória)
- [x] Lembretes a cada 15 min por agendador externo (cron-job.org; GET/POST `/internal/send-reminders`)
- [x] Pix pago após expirar: reativa se o horário estiver livre, senão estorna (Mercado Pago) e avisa; "Pix a estornar" no dashboard
- [x] Google Calendar: eventos *Ocupado* da agenda pessoal bloqueiam horários (events.list, cache 2 min)
- [x] "Meu agendamento" mostra o negócio do agendamento em qualquer domínio
- [x] Guia das variáveis: `docs/VARIAVEIS.md`

## Vitrine do portfólio ✅
- [x] GitHub Actions: API (lint, tipos, unitários, e2e com Postgres, build) e web (lint, tipos, build) + badge no README
- [x] Prints regenerados; `PUBLIC_WEB_URL` faz o card "Seu link de agendamento" mostrar o domínio da demo em vez de localhost

- [x] Pix migrado da Payments API (sendo descontinuada) para a Orders API do Mercado Pago

- [x] "Conectar Mercado Pago" por OAuth: cada negócio autoriza a conta e o Pix cai direto nela (tokens cifrados e renovados)

## Pendências / ideias
- Ver "Limitações conhecidas e próximos passos" no README.
