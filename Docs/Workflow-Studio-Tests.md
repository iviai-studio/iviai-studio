# Workflow Studio Tests

## Problemas encontrados:
- (OK) Quando existem mais de input de imagem no workflow, as imagens pré carregadas no grafo do comfui.org são usadas caso não se preencha uma das imagens pela interface de submissão de workflows.
- (OK) Parâmetros promovidos de Subgraphs (como o toggle `custom_size` em `ComfySwitchNode.switch`) não eram importados automaticamente nem exibidos com rótulo amigável no Workflow Studio.
- Caracteres estranhos aparecem no workflow estranho quando selecionada interface em português.

## Melhorias essenciais:
- (OK) Estude e apresente propostas para uma melhoria visando mais uma opção de edição pelo WorkFlow Studio, para que seja possível excluir a midia de imagem/audio/video remotos caso o download tenha sido realizado com sucesso. 
- (testar) Atualmente, no Workflow studio do ForgeHub, quando existe a possibilidade de informar muitas imagens, a exemplo do workflow/meta anexados em que é possivel anexar até 10 imagens ao job, não é possível fazer uso da carga dinamica das imagens com um parâmetro único, configurado e exibida na imagem em anexo com MAX IMAGES = 10. O  ForgeHub em seu workflow/meta v2 não parece estar preparado para o vinculo das imagens informadas a partir de um parâmetro único e seu envio dinâmico de acordo com o número de imagens selecionadas pelo usuário. Me parece que existia essa possibilidade no workflow/meta v1. Busque soluções para a questão do workflow/meta v2.
- Na seleção de um controle no preview do Workflow Studio, selecionar os parâmetros correspondentes nos demais paineis (central e de nós disponíveis). Fazer equivalentemente o mesmo na seleção de parâmetros e nós (2º e 1º paines do Workflow Studio respectivamnente), a fim de facilitar encontrar a correspondência entre eles e fazer os ajustes necessários nos parâmetros visualizando imediatamente os efeitos. Os paines devem ser rolados para cima ou para baixo para possibilitar a exibição automática, dos nós, parâmetros e respectivos controles no painel de preview.
- O uso das setas para movimentar os parâmetros do painel central deve garantir que após o movimento, o parâmetro que acabou de ser movimento fique selecionado e visível em tela para dar continuidade ao movimento sem precisar buscar o parâmetro que acabou de ser movimentado e, dando sequencia ao movimento se necessário, com maior facilidade.
- Possibilidade de recuperar várias mídias (audio, video, imagem e textos) na saida e não só uma imagem/video/audio - Entender como isso vem sendo tratado hoje e como poderia ser mapeando a questão em controles a serem configurados pelo WorkFlow Studio, assim como os parâmetros, para viabilizar a visualização de vários outputs. 

## Bugs antigos:
- Output viewer:
    - Após exclusão física da imagem pelo visaulizador de outputs, e respectiva geração de nova imagem em sequência por um workflow, o visualizador de outputs exibe thumbnail da imagem anterior. Após realização de CTRL+F5 no navegador, o problema é resolvido e é possível visualizar o thumbnail da nova imagem gerada. Provavelmente o nome do arquivo deve estar sendo reaproveitado, e o cache do navegador exibe erradamente o thumbnail da imagem antiga.