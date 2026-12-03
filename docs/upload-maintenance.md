# Limpeza das sessões de envio expiradas

A Edge Function usa uma credencial exclusiva para a ação `cleanup_expired_uploads`. Cada execução reivindica até 20 sessões vencidas e limpa os dados do formulário no banco antes de solicitar a exclusão da mídia temporária pelo Storage. Se a exclusão falhar, uma execução posterior pode tentar novamente. As imagens finais já vinculadas a uma submissão recebida são preservadas.

A data de expiração da sessão recebe cinco minutos de margem antes que a limpeza remova os arquivos. Esse intervalo cobre a diferença entre a criação da sessão e a emissão das URLs assinadas. O fluxo também executa uma limpeza menor durante novos envios.

## Provisionamento por ambiente

1. Configure `INOVART_MAINTENANCE_TOKEN` nos segredos da Edge Function com um valor aleatório de 32 a 256 caracteres.
2. No Vault do mesmo projeto, crie o segredo `inovart_cleanup_token` com o valor configurado na função. Crie `inovart_cleanup_endpoint` com a URL HTTPS completa da função, terminada em `/functions/v1/inovart-api`.
3. Execute [schedule-upload-cleanup.sql](../supabase/maintenance/schedule-upload-cleanup.sql) no projeto autorizado com o executor responsável pelo Cron. A configuração é separada da migração porque depende de credenciais e endereços de cada ambiente.
4. Valide com uma sessão sintética vencida há pelo menos cinco minutos e mídia temporária no bucket privado. Aguarde uma execução sem submeter outro formulário. Confira a remoção no banco e no Storage, a resposta HTTP da função e a preservação de uma imagem final vinculada a uma submissão.
5. Após restaurar ou clonar um ambiente, confira a URL e o token do projeto restaurado antes de habilitar a tarefa.

O histórico do Cron confirma o agendamento das chamadas. A confirmação de limpeza vem do status HTTP (`200` quando o lote conclui e `503` quando alguma sessão deve ser repetida), dos registros da Edge Function e do Storage. [Agendamento de Edge Functions no Supabase](https://supabase.com/docs/guides/functions/schedule-functions)