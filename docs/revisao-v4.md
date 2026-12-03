# InovArt V4 — revisão de preservação

A V4 reúne as duas rodadas registradas no [diagnóstico de referência](diagnostico-2026-12-02.md), na [primeira implementação](evolucao-2026-12-02.md) e na [segunda rodada](evolucao-segunda-rodada-2026-12-03.md). Os arquivos mantêm o histórico e os créditos anteriores.

| Área | Resultado da revisão |
| --- | --- |
| Privacidade, acervo e busca | O código usa projeções públicas explícitas, mantém campos históricos privados e distingue falha de conexão, incompatibilidade e ausência de resultados. A taxonomia, os termos relacionados e a paginação dependem das migrações de 2 de dezembro. |
| Contas, perfil e obras | Os formulários usam Supabase Auth e as permissões do painel são aplicadas por perfil e papel no banco. O painel, imagens privadas, revisão de obras e alterações de disponibilidade dependem das migrações de 3 de dezembro e da configuração remota. |
| Curadoria e autoria | Solicitações de perfil e publicações têm filas distintas. A declaração vigente exige autoria sem IA por obra. Declarações históricas foram preservadas. As regras de gravação e publicação vigentes dependem das versões de dezembro e da Edge Function correspondente. |
| Contato | A integração mantém a caixa de entrada privada no Supabase. O recebimento exige o proxy e a Edge Function configurados. Os estados adicionais e a auditoria da caixa dependem da migração de 3 de dezembro. |
| Interface e 3D | Rotas institucionais, validação local dos formulários e carrossel podem ser avaliados no frontend. Os 15 modelos são carregados por seleção. A versão anterior do vaso foi preservada e os demais têm créditos e licença registrados. |
| Artigo | São preservados os resultados dos testes anteriores e a separação entre avaliação interna, teste automatizado e validação integrada. |

## Ajustes desta revisão

A V4 exige projeto e chave publicável explícitos para evitar que uma prévia sem configuração use o backend original. A vinculação ao identificador da hospedagem anterior foi retirada do manifesto da V4. O provisionamento administrativo passou a receber o e-mail na transação autorizada. E-mails operacionais e arquivos de ambiente não integram a árvore publicada da V4.

## Verificação remota de leitura

No `test-artesao`, a Data API respondeu para as colunas básicas de categorias e os endpoints de saúde de Auth e Storage retornaram HTTP 200. O endpoint da Edge Function existente recusou GET com HTTP 405, o que confirma a rota, mas não valida envio ou curadoria. A API retornou coluna inexistente para taxonomia, cidade e disponibilidade, e não encontrou as tabelas de contas e revisões nem o RPC de busca da V4. O contato de ponta a ponta, a confirmação de e-mail, o Google OAuth, as permissões efetivas de publicação e a promoção de mídia permanecem sem validação integrada. As verificações anteriores de código e em ambiente isolado estão nos registros das duas rodadas.

A inspeção foi feita por GET, sem receber registros pessoais. O histórico público herdado foi preservado. A revisão de privacidade se aplica à árvore da V4 e aos arquivos novos da publicação.

## Preparação futura

A [ativação remota](ativacao-remota-segunda-rodada.md) registra o procedimento de integração. A publicação precisa de ambiente isolado, migrações compatíveis, verificação de Auth e Storage, implantação das funções e teste integrado de curadoria e contato. As operações no Supabase nesta revisão são somente de leitura.
