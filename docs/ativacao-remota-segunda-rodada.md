# InovArt — integração remota e roteiro de teste

## Infraestrutura independente da V4

Em 3 de dezembro de 2026, foram definidos um [repositório próprio](https://github.com/laampiao/InovArt-v4) e o [projeto Supabase exclusivo](https://supabase.com/dashboard/project/sswhmhvqkwozjvrfhgum), referência `sswhmhvqkwozjvrfhgum`, com API em `https://sswhmhvqkwozjvrfhgum.supabase.co`. A Vercel é o destino do frontend Next.js. A exportação estática para GitHub Pages não comporta as rotas de servidor usadas pelo contato e pela curadoria. [Limites da exportação estática do Next.js](https://nextjs.org/docs/app/guides/static-exports#unsupported-features)

- **Configurado no código.** A V4 recebe URL, chave publicável e configuração do proxy por ambiente. O esquema, a taxonomia, as políticas RLS e as funções de banco estão nas 14 migrações versionadas. Os bastidores técnicos e o diagnóstico do commit `36c6b73` permanecem no histórico.
- **Verificado anteriormente.** Os [registros da segunda rodada](evolucao-segunda-rodada-2026-12-03.md) incluem 29 testes Node, cenários SQL com as 14 migrações, testes simulados da Edge Function e revisão visual. A [revisão da V4](revisao-v4.md) preserva as inspeções dos projetos anteriores. Esses testes não comprovam o funcionamento na infraestrutura nova.
- **Hospedagem preparada.** O projeto `inovart-v4` foi criado num espaço Hobby da Vercel para a implantação independente.
- **Pendente no ambiente remoto.** A listagem inicial da CLI não incluiu o novo Supabase na conta autenticada. As migrações, a configuração de Auth, Storage, Edge Function e Cron, a publicação e a validação integrada aguardam acesso ao projeto.

## Execução e inspeção local

Use Node e `npm run dev`, com `NEXT_PUBLIC_SUPABASE_URL=https://sswhmhvqkwozjvrfhgum.supabase.co` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` do mesmo projeto em `.env.local`. Mantenha `INOVART_BACKEND_READY=false` até configurar o proxy. Para verificar navegação, carrossel e validação de formulário sem acesso remoto, inicie o frontend com a chave publicável vazia.

## Ativação do projeto exclusivo

1. Confirme `sswhmhvqkwozjvrfhgum` na listagem da CLI autenticada. Consulte o catálogo e o histórico com `npx supabase db query "<SELECT>" --remote=sswhmhvqkwozjvrfhgum --read-only` antes de qualquer gravação.
2. Compare o histórico à lista de `npx supabase db push --remote=sswhmhvqkwozjvrfhgum --dry-run --skip-vault`. Se o estado inicial corresponder à linha de base, aplique as versões pendentes com `npx supabase db push --remote=sswhmhvqkwozjvrfhgum --skip-vault`. A publicação começa com acervo vazio. Os testes usam registros fictícios descartáveis e removem apenas os dados gerados para essa finalidade.
3. Em Auth, defina como **Site URL** a URL HTTPS da prévia, autorize o retorno em `/conta/confirmar` e `/auth/callback`, habilite confirmação de e-mail e mantenha a integração Google editorial. Use os templates de [confirmação](../supabase/templates/confirmacao.html) e [recuperação](../supabase/templates/recuperacao.html) no painel do projeto. Configure SMTP no Supabase se o envio do projeto tiver limitações. [Auth por senha e confirmação](https://supabase.com/docs/guides/auth/passwords)
4. Publique a função pela API com `npx supabase functions deploy inovart-api --remote=sswhmhvqkwozjvrfhgum --use-api --no-verify-jwt`. A função autentica o proxy e valida novamente o token do operador antes das ações editoriais. [Implantação remota de Edge Functions](https://supabase.com/docs/guides/functions/deploy)
5. Na hospedagem de prévia, defina `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` do projeto escolhido. Defina `SITE_ORIGIN` como a origem HTTPS da prévia e `INOVART_PROXY_TOKEN` como um segredo de alta entropia, exclusivo desse ambiente. A função lê o hash SHA-256 desse segredo em `private.integration_settings`, chave `proxy_token_sha256`. Preserve o segredo já configurado se estiver operacional. Ao provisionar outro, armazene no banco apenas seu hash hexadecimal com `insert into private.integration_settings(key,value) values ('proxy_token_sha256','HASH_SHA256') on conflict (key) do update set value=excluded.value;`. Habilite `INOVART_BACKEND_READY=true` após conferir o par. As chaves de serviço e o token do proxy são privados.
6. Confirme os buckets `public-media`, `submission-media` e `artist-review-media` e habilite a [manutenção agendada](upload-maintenance.md). Notificações da caixa de entrada são opcionais. Se a equipe confirmar o destino institucional, configure na Edge Function `INOVART_CONTACT_NOTIFICATION_TO`, `INOVART_CONTACT_NOTIFICATION_FROM` com domínio remetente verificado e `INOVART_CONTACT_RESEND_KEY`. O aviso não inclui conteúdo nem remetente da mensagem. Nenhum endereço público foi inferido a partir das credenciais editoriais.

## Acesso administrativo

1. Abra `/admin/login` na prévia e entre pelo Google com a identidade administrativa indicada pelo responsável. O callback pode recusar acesso antes do provisionamento, mesmo após a criação da identidade confirmada no Supabase.
2. No SQL Editor do projeto `sswhmhvqkwozjvrfhgum`, execute [provision-inovart-admin.sql](../supabase/maintenance/provision-inovart-admin.sql). Na mesma transação do script, use `SET LOCAL inovart.admin_email = '<e-mail da identidade verificada>'` antes do bloco SQL. O SQL exige um vínculo Google verificado e registra a concessão. Se esse vínculo ainda não existir, faça a autenticação primeiro.
3. Entre novamente pelo Google para receber a sessão atualizada. `/admin/usuarios` e `/admin/publicacoes` são as filas da rodada. `/admin/mensagens` é a caixa de entrada privada, e as propostas anteriores continuam em `/admin/submissoes`. As operações de vincular identidade antiga e suspender uma conta são exclusivas do administrador.

## Roteiro da prévia

1. Registre uma conta descartável do artista em `/conta`. Confirme pelo e-mail. Teste o login, a saída, o pedido de recuperação e a troca de senha.
2. Abra `/painel-artista`, selecione duas áreas, salve o perfil e o envie para avaliação. Verifique que a criação de obras está indisponível enquanto o perfil aguarda revisão. Em outra sessão, abra `/admin/usuarios`, solicite uma correção, permita o reenvio e aprove.
3. Na conta de artista, crie uma obra com imagem, classificação e declaração. Em `/admin/publicacoes`, revise, aprove e publique a revisão. Altere o preço e a disponibilidade. Submeta uma nova descrição e confira que a versão anterior continua pública até nova publicação. Use outra conta para verificar o isolamento. Após arquivar ou excluir a obra de teste, confirme que a rota pública não a mostra.
4. Pesquise artistas e obras com e sem acentos, por técnica e material, e atravesse a segunda página. Envie uma mensagem fictícia pela página de contato. Confirme a resposta HTTP de recebimento, a chegada na caixa privada e as transições de lida, respondida e arquivada.
5. Registre o ambiente, os testes aprovados e as pendências separadamente neste guia. Na Vercel, confira navegação desktop e mobile, carregamento do carrossel 3D e exibição de imagens publicadas. Remova apenas os registros e objetos criados pelo teste e confira a limpeza.
