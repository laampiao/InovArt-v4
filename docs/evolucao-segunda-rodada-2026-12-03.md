# InovArt — segunda rodada após avaliação exploratória

**Data** 3 de dezembro de 2026. A rodada partiu da avaliação manual local do responsável pelo projeto. A referência anterior continua registrada no [diagnóstico do commit 36c6b73](diagnostico-2026-12-02.md) e no [registro da primeira implementação](evolucao-2026-12-02.md).

| Observação ou decisão | Alteração | Evidência prevista ou executada |
| --- | --- | --- |
| Artistas e obras não carregavam | O checkout sem configuração consultava `test-artesao`, projeto em que a leitura básica de categorias respondia, mas as colunas da taxonomia e o RPC de busca ainda estavam ausentes na inspeção pública. A interface distingue incompatibilidade de esquema, conexão e erro do serviço. Busca e limpar filtros ficam junto dos controles. | HTTP público anterior, testes SQL de acervo com 108 resultados e validação remota após aplicação das migrações. |
| Participação indisponível e criação de contas autorizada | Conta por e-mail e senha do Supabase, confirmação, recuperação, alteração de senha, saída e perfil com múltiplas áreas. A avaliação de perfil precede o envio de obras. O proxy público antigo só admite finalização de sessões já emitidas para preservar envios em andamento. | Validação de formulários, contratos SQL com papéis distintos e verificação integrada de Auth pendente de acesso remoto autorizado. [Ativação remota](ativacao-remota-segunda-rodada.md) |
| Revisão de perfil e conteúdo | Filas separadas. Obras podem ter revisão privada sem retirar a versão publicada. Preço e disponibilidade mudam de imediato. Arquivar ou excluir elimina a exposição pública. Vinculação a perfil antigo exige verificação independente e decisão de administrador, com auditoria. | Contrato SQL de perfil, aceite, edição, segregação de propriedade, publicação, revogação, preço, revisão e retirada. |
| Nova política de autoria | Declaração 2026-12-03 por obra exige produção humana sem IA em todas as etapas. O histórico de declarações é preservado. Propostas ainda pendentes com assistência declarada não podem ser aprovadas. A revisão é humana. | Testes da validação versionada e dos estados de publicação. [Diretrizes](../app/diretrizes/page.tsx) |
| Contato falhava com configuração ausente | O destino anterior, quando habilitado, era a tabela privada `contact_messages` do Supabase, exibida na área editorial. Não havia envio de e-mail externo configurado no código. A caixa agora marca mensagens como lidas, respondidas e arquivadas, permite abrir o cliente de e-mail do operador e registra a mudança de estado. Notificação opcional leva só o aviso de nova mensagem. | Testes da Edge Function e do acesso/auditoria SQL. O envio real será testado com dados fictícios após a configuração do proxy. |
| Validação difícil | Campos inválidos recebem mensagens específicas, com foco e rolagem até o primeiro problema. O texto preenchido é preservado em erros. Processamento e sucesso são exibidos separadamente. | Testes de conta e conferência no navegador do foco no primeiro campo inválido do contato, com o nome preenchido preservado. |
| Objetos 3D e qualidade visual | O vaso foi preservado e a coleção ganhou 14 modelos GLB licenciados, com carregamento por objeto, rotação, alternância automática, navegação manual, pausa e preferência por movimento reduzido. | Testes de geometria e licenças, por arquivo. [Créditos](../public/models/arte/licenciados/creditos.json) |
| Configuração administrativa | O procedimento para a conta indicada exige identidade Google com e-mail confirmado no Auth e registra o provisionamento. O papel não pode ser atribuído por formulário. | O SQL rejeitou a identidade sem vínculo Google e aceitou a identidade simulada com confirmação. [Procedimento](../supabase/maintenance/provision-inovart-admin.sql) |
| Ambiente de desenvolvimento | O projeto roda na hospedagem existente e no Supabase remoto. A preparação de uma stack Docker foi interrompida. As instruções atuais usam a CLI pela API remota ou o painel do Supabase. | A execução de migrações, a entrega de e-mail, o Storage e a hospedagem real precisam de integração autorizada no projeto de testes. |

## Migrações da rodada

- [Contas, propriedade, revisões e papéis](../supabase/migrations/20261203090000_artist_accounts_and_publications.sql)
- [Mídia, caixa de entrada, manutenção e política legada](../supabase/migrations/20261203100000_artist_media_and_inbox.sql)
- [Recibos de autoria da versão vigente](../supabase/migrations/20261203103000_current_authorship_receipts.sql)

## Resultados e evidências

- `npm test` validou 29 testes. A suíte SQL aplicou 14 migrações, verificou o provisionamento administrativo e executou os cinco cenários de acervo, privacidade, caixa de entrada, painel do artista e fluxo anterior.
- No navegador, foram confirmados o carregamento de GLB, a alternância automática e manual, a rotação, o movimento reduzido e a ausência de rolagem horizontal a 390 px. O acervo foi simulado apenas na captura para reproduzir a mesma base visual da rodada anterior. A captura anterior fica em `outputs/depois-home.png`. As desta rodada ficam em `outputs/rodada2-home.png`, `outputs/rodada2-home-mobile.png`, `outputs/rodada2-paleta.png` e `outputs/rodada2-contato-validacao.png`.
- A referência remota de testes foi confirmada pelo responsável. A CLI não tinha autenticação administrativa na última verificação. A etapa de integração remota permanece pendente. Não houve aplicação remota nem provisionamento do administrador real nesta etapa.

## Limitações e rastreabilidade

O PostgreSQL em memória executa as migrações e as políticas reais com um esquema mínimo de Auth e Storage. A Edge Function tem testes que substituem o transporte remoto. Essas verificações não demonstram entrega de e-mail, OAuth Google, promoção de mídia ou latência no Supabase hospedado. O diagnóstico manual é exploratório e interno, sem participantes externos nem medidas de usabilidade. O Codex auxiliou no código, na seleção de arquivos 3D existentes, nos testes e na documentação. A validação editorial e as decisões do projeto permanecem sob responsabilidade da equipe.
