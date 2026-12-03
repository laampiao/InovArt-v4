# InovArt V4

O InovArt divulga, preserva e valoriza a produção artística humana. O projeto extensionista nasceu em Varginha e recebe propostas de artistas de diferentes localidades, áreas e práticas.
A [InovArt V4](https://inovart-v4.vercel.app) tem infraestrutura independente. A [versão original](https://inovart-phi.vercel.app/) continua em sua hospedagem histórica.

## Desenvolvimento

Node 24; npm install; npm run dev. A prévia usa http://localhost:5173.

Comandos de validação:
- npm test
- npm run lint
- npx tsc --noEmit
- npm run build

A V4 usa o projeto Supabase exclusivo `sswhmhvqkwozjvrfhgum`. Para executar o frontend conectado, configure sua URL e sua chave publicável em `.env.local`. O [guia de ativação](docs/ativacao-remota-segunda-rodada.md) registra o estado da integração e as variáveis da hospedagem independente.

O acervo público consulta Supabase. Conteúdo de demonstração aparece somente quando não há registros publicados e é identificado explicitamente. Erros de conexão não são tratados como acervo vazio.

## Rotas

Públicas: início, artistas, obras, detalhes de perfil e obra, sobre, contato, participação e diretrizes de publicação. Os endereços históricos `/artesaos` e `/trabalhos` continuam operando.

Editorial: login com Google para contas previamente autorizadas, fila de propostas, revisão com imagens privadas, edição de perfis/trabalhos/categorias e mensagens.

## Estado da integração

Os formulários públicos usam validação em duas camadas, limitação de abuso e armazenamento privado. A participação usa conta de artista por e-mail e senha com aprovação editorial de perfil. O Google OAuth atende à equipe editorial. As migrações de dezembro, condições de validação e pendências estão no [registro de implementação](docs/evolucao-2026-12-02.md). O [estado histórico da integração](docs/activation.md) registra o provisionamento inicial da área editorial.

Chaves privadas nunca usam `NEXT_PUBLIC_`. As variáveis de execução da V4 estão no [guia de ativação remota](docs/ativacao-remota-segunda-rodada.md).

## Referências

- [Segunda rodada de implementação](docs/evolucao-segunda-rodada-2026-12-03.md)
- [Ativação e testes no Supabase remoto](docs/ativacao-remota-segunda-rodada.md)
- [Diagnóstico inicial no commit 36c6b73](docs/diagnostico-2026-12-02.md)
- [Arquitetura e pesquisa da versão inicial](docs/architecture-and-research.md)
- [Migrações do Supabase](supabase/migrations)
- [Guia de ativação](docs/activation.md)

A V4 publica o frontend Next.js em uma hospedagem independente. O acesso à área editorial exige uma sessão com papel autorizado no Supabase da V4.
