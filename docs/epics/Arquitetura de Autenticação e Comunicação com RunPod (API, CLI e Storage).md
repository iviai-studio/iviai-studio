# Arquitetura de Autenticação e Comunicação com RunPod (API, CLI e Storage)

Este documento consolida as conclusões técnicas sobre autenticação, escopo de privilégios, uso do CLI (`rp login`) e estratégias de leitura/gravação em Network Volumes no RunPod, servindo de especificação base para evolução da camada de comunicação da aplicação.

---

## 1. Autenticação nas APIs do RunPod (REST / GraphQL)

* **Login com Google (OAuth 2.0 / OIDC) não é aceito nas APIs:** O provedor Google atua exclusivamente como IdP para a sessão web do Console (`console.runpod.io`) e para etapas de aprovação em navegador. O RunPod não oferece endpoint de *token exchange* nem registro de *OAuth Apps* públicos ("Sign in with RunPod") para aplicações de terceiros.
* **Autenticação obrigatória:** Todas as chamadas diretas às APIs REST e GraphQL (Pods, Serverless, Network Volumes, Templates) exigem uma **API Key do RunPod** no cabeçalho `Authorization: Bearer <RUNPOD_API_KEY>` (único esquema `bearerAuth` na OpenAPI oficial).

### Comparativo dos métodos de obtenção de credenciais

| Método | Mecanismo | Suporta Google SSO? | Cenário de uso |
| :--- | :--- | :--- | :--- |
| **API Key (Console)** | Criada manualmente em *Credentials → API Keys* (*Scoped* / *Restricted* / *Read Only*). | Indiretamente (apenas para autenticar no Console). | Aplicações, automações, servidores *headless* e CI/CD. |
| **CLI (`rp login`)** | Abre aprovação no navegador, gera uma API Key e a grava em `~/.runpod/config.toml`. | Sim (na etapa do navegador). | Aplicações locais na estação do usuário (requer interação humana inicial). |
| **CLI por e-mail (`runpod login --agent`)** | Envia código temporário de 6 dígitos por e-mail para gerar e salvar uma API Key. | **Não.** Bloqueado em contas com SSO, MFA ou organizações. | Contas individuais simples sem SSO/MFA. |
| **MCP Hospedado (`mcp.runpod.io`)** | Fluxo OAuth proprietário no navegador, sem persistir chave em disco. | Sim (no consentimento web). | Exclusivo para clientes MCP (agentes de IA). Não substitui REST/GraphQL. |

---

## 2. Ciclo de Vida, Privilégios e Precedência do `rp login`

### Validade
* **Indeterminada (não expira automaticamente):** O `rp login` não emite JWT temporário nem utiliza *refresh token*. Ele apenas automatiza a emissão e persistência de uma **API Key padrão** em `~/.runpod/config.toml`.
* **Revogação:** A credencial só deixa de funcionar se for revogada manualmente no Console (*Settings → API Keys*) ou se `~/.runpod/config.toml` for apagado/sobrescrito.
* *(Exceção pontual)*: No fluxo `rp login --agent --email`, apenas o código de 6 dígitos expira; a API Key gravada após a troca tem validade indeterminada.

### Privilégios: `rp login` vs. `RUNPOD_API_KEY`
Não há um sistema de permissões distinto para o CLI; a diferença está na granularidade no momento da criação:

| Critério | `rp login` (via navegador) | `RUNPOD_API_KEY` (Console) | `rp login --api-key <CHAVE>` |
| :--- | :--- | :--- | :--- |
| **Escopo padrão** | Amplo (Pods, Serverless, Flash, Secrets, Registries, SSH). | Nenhum por padrão (exige seleção explícita via *Scoped API Keys* / REST API v2). | Herda exatamente o escopo da chave fornecida. |
| **Menor privilégio** | Baixo (não permite filtrar escopos no fluxo web do CLI). | Alto (granularidade por serviço e operação). | Alto (se a chave gerada for restrita). |
| **Expiração** | Indeterminada. | Configurável na criação. | Conforme configuração da chave. |

*(Nota: o `runpodctl` pré-instalado dentro de um Pod em execução utiliza automaticamente uma **Pod-scoped API key**, restrita ao próprio Pod e não à conta inteira).*

### Regra de precedência (Ponto de atenção crítico)
* A variável de ambiente `RUNPOD_API_KEY` tem **prioridade absoluta** sobre `~/.runpod/config.toml` no SDK oficial e no CLI (`rp` / `runpodctl`).
* Se uma variável `RUNPOD_API_KEY` antiga ou revogada permanecer definida no ambiente, as chamadas retornarão `401` mesmo após um `rp login` válido.

---

## 3. Impacto da Adoção do `rp login` na Aplicação

Para uma aplicação que já opera com uma `RUNPOD_API_KEY` de acesso completo, a migração para `rp login` **não gera problemas de autorização** (os escopos são equivalentes), mas impõe ajustes na camada de leitura de credenciais:

1. **Se a aplicação usa o SDK oficial (Python):** Nenhuma alteração de código é necessária, pois o SDK lê `~/.runpod/config.toml` automaticamente quando `RUNPOD_API_KEY` não está definida.
2. **Se a aplicação faz chamadas HTTP diretas (REST/GraphQL):** O `rp login` não define variáveis de ambiente. A aplicação precisará implementar a leitura e *parse* de `~/.runpod/config.toml` para extrair a chave e injetá-la em `Authorization: Bearer <chave>` (ou encapsular o CLI).
3. **Saneamento de ambiente:** Garantir que `RUNPOD_API_KEY` não esteja definida com valor obsoleto quando o modo `rp login` estiver ativo.
4. **Restrição de execução:** O fluxo `rp login` é viável apenas em execução local (estação com navegador), sendo incompatível com containers *headless* ou pipelines sem interface gráfica.

---

## 4. Acesso a Storages (Network Volumes): Leitura e Gravação de Arquivos

A API Key principal do RunPod (ou `rp login`) autoriza **apenas operações de infraestrutura** sobre volumes (criar, listar, redimensionar, excluir). Ela **não** autoriza I/O direto de arquivos.

### Estratégia A: API S3 / `runpodctl network-volume` (Sem Pod ativo)
* **Credenciais obrigatórias:** Par separado composto por `S3 Access Key` (`user_...`) e `S3 Secret Key` (`rps_...`).
* **Limitação de automação:** **Não é possível criar S3 API Keys via `rp login`, CLI ou APIs REST/GraphQL.** A criação é exclusivamente manual no Console web (*Credentials → S3 API keys*), com exibição única da *Secret Key*.
* **Configuração:** As chaves S3 precisam ser fornecidas separadamente à aplicação (variáveis `RUNPOD_S3_ACCESS_KEY` / `RUNPOD_S3_SECRET_KEY`, flags ou inserção manual como `s3AccessKey` / `s3SecretKey` em `~/.runpod/config.toml`).
* **Metadados necessários:** Volume ID (usado como nome do *bucket*) e endpoint do datacenter (`https://s3api-<DATACENTER>.runpod.io/`). Estes podem ser descobertos automaticamente via API principal.
* **Restrição:** Disponível apenas para **Network Volumes** em datacenters compatíveis (não suportado em Global Volumes).

### Estratégia B: Transferência via Pod (SSH / SCP / Rsync / SFTP) — *100% automatizável*
É o único caminho que dispensa intervenção manual do usuário no Console para criação de chaves S3:
1. A aplicação gera um par de chaves SSH localmente.
2. Registra a chave pública na conta RunPod via CLI (`rp ssh add` ou `runpodctl ssh add-key`).
3. Provisiona um **Pod de CPU** temporário (baixo custo) com o Network Volume montado.
4. Obtém IP público e porta SSH (ou proxy SSH + Pod ID) via API principal.
5. Executa leitura/gravação de arquivos via SCP/Rsync/SFTP.
6. Destrói o Pod temporário ao concluir.

### Restrições específicas de Serverless
* **Sem SSH:** Workers Serverless são efêmeros e acessíveis apenas via HTTP (`/run`, `/runsync`). Não suportam SSH, SCP, Rsync ou SFTP.
* **Integração com Network Volume no Serverless:**
  * **Via Pod auxiliar (recomendado sem S3):** Como o Network Volume é desacoplado da computação (no mesmo datacenter), o Pod de CPU temporário da Estratégia B pode preparar/atualizar os arquivos no volume; em seguida, o endpoint Serverless monta o mesmo volume em `/runpod-volume`.
  * **Via handler do worker:** Implementar rota no código do worker Serverless para baixar/enviar arquivos de/para URLs externas diretamente em `/runpod-volume`.
  * **Limite de payload:** Transferir binários diretamente no JSON da requisição Serverless é inviável para modelos/arquivos grandes devido aos limites da API (`10 MB` em `/run` e `20 MB` em `/runsync`).

### Matriz resumo de credenciais

| Operação | API Key principal / `rp login` | Credencial adicional obrigatória |
| :--- | :--- | :--- |
| Gerenciar volumes (criar, listar, redimensionar, deletar) | Suficiente | Nenhuma |
| I/O direto em Network Volume (API S3 / `runpodctl`) | Apenas para descobrir Volume ID e datacenter | **S3 Access Key + S3 Secret Key** (criação manual no Console) |
| I/O via Pod montado (SCP / Rsync / SFTP) | Para subir Pod, registrar chave pública e obter IP/porta | **Chave privada SSH** (gerável e registrável automaticamente) |

---

## 5. Diretrizes para Implementação na Aplicação

1. **Provedor de Credenciais Unificado:**
   * Implementar resolução em cascata configurável: `RUNPOD_API_KEY` (se explicitamente selecionada) ou leitura direta de `~/.runpod/config.toml` (para suportar `rp login` nativamente em chamadas HTTP diretas).
   * Expor na interface/CLI da aplicação um diagnóstico de conflito caso `RUNPOD_API_KEY` esteja sobrescrevendo `~/.runpod/config.toml`.
   * Permitir acionar `rp login` pela aplicação para reduzir atrito de onboarding em contas com Google SSO, documentando que o escopo gerado é amplo.

2. **Camada Abstrata de Transferência de Arquivos (Storage Adapter):**
   * **Modo Zero-Config (Padrão automatizado):** Implementar gerenciamento automático de chave SSH + ciclo de vida de Pod CPU temporário no datacenter do Network Volume para upload/download/sincronização via Rsync/SFTP (atendendo tanto Pods GPU quanto endpoints Serverless).
   * **Modo S3 (Opcional / Avançado):** Habilitar transferência direta sem Pod apenas quando o usuário informar manualmente `S3 Access Key` e `S3 Secret Key` na configuração da aplicação, validando compatibilidade do datacenter antes da operação.