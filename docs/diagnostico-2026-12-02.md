# InovArt — diagnóstico técnico de referência

**Data** 2 de dezembro de 2026
**Base observada** commit `36c6b73`, anterior às mudanças desta etapa
**Natureza** avaliação exploratória interna, seguida de inspeção local do código e das migrações

A prioridade foi reduzir a exposição de dados no banco e na API pública. A classificação compartilhada entre formulário, curadoria e acervo foi definida como dependência dos filtros. Apresentação e textos institucionais poderiam avançar em paralelo.

| Prioridade | Achado anterior à implementação | Critério de aceite aprovado |
| --- | --- | --- |
| P0 · Privacidade e autorização | Bairro ou região ainda eram solicitados. A listagem atribuía Varginha quando faltava localização. O acesso público às tabelas publicadas incluía colunas internas. | Cidade opcional, ausência de indicação geográfica quando omitida, bairro e IDs de origem fechados na API pública. Verificar acesso de visitante, usuário autenticado comum e editor. Limpar sessões expiradas sem esperar novos envios. |
| P1 · Participação e autenticação | A versão analisada recebia propostas sem conta. O OAuth era editorial. A inconsistência relatada para criação de conta ficou sem reprodução. A página informava 5 MB, e o navegador aceitava originais de até 25 MB antes de otimizar. | Explicar os dois limites, enviar proposta válida à fila, negar acesso a sessões sem papel editorial. Tratar contas públicas como decisão de produto separada. |
| P1 · Classificação | A lista misturava materiais e práticas. O editor admitia múltiplos vínculos. Formulário e aprovação preenchiam um vínculo no perfil e deixavam as obras sem classificação. | Compartilhar áreas, categorias, especialidades e técnicas. Selecionar múltiplas áreas por artista e classificar cada obra. Manter materiais, ferramentas, estilos e gêneros como descritores. Preservar itens legados para revisão editorial. |
| P1 · Busca | Até 100 registros eram carregados antes de filtrar. A busca por substring normalizava acentos e caixa em título, subtítulo e local. | Encontrar obras além desse recorte. Combinar texto e filtros, incluir descendentes, tolerar erros simples e ordenar correspondências exatas antes das aproximadas. |
| P1 · Apresentação e abrangência | A página inicial exibia perfis antes das obras e restringia o convite a artesãos de Varginha. Retratos dominavam os cartões de artistas. | Priorizar obras, usar retratos como identificação, incluir artistas de diferentes localidades e práticas tradicionais e digitais, manter Varginha como origem e preservar links. |
| P1 · Autoria e curadoria | A revisão já criava rascunhos. O formulário pedia permissão de divulgação, com ausência de declaração específica de autoria humana. | Apresentar diretrizes antes do envio. Guardar declaração por obra e versão consultável pela equipe. Distinguir os registros anteriores e manter publicação explícita. |
| P2 · Contatos | E-mail, telefone e Instagram tinham consentimento individual. | Validar canais adicionais, iniciar privados e retirar da API pública após revogação. |

## Evidência registrada na etapa de diagnóstico

Os 21 testes existentes passaram, assim como lint, checagem TypeScript e build. O diagnóstico original foi somente leitura no código versionado. A inspeção abrangeu o formulário de participação, as consultas do acervo, as migrações de concessão de acesso e a revisão editorial. OAuth real, permissões e uploads no Supabase hospedado e usabilidade com o público-alvo ficaram pendentes.

Esta referência documenta diferenças observadas no código e não mede a experiência de usuários externos. Mudanças e resultados posteriores são registrados no [registro de implementação](evolucao-2026-12-02.md). A supervisão humana permanece responsável por decisões editoriais e pela validação dos resultados que forem levados ao artigo.
