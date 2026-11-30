# Outro Lado — Painel de Exibição

Extensão do Owlbear Rodeo para o Mestre carregar, pré-visualizar, publicar, ocultar e remover um documento HTML. Os jogadores recebem somente uma superfície preta ou o documento publicado, renderizado em um iframe isolado.

## Instalação

Manifesto: `https://github.com/Onze1Onze/Sistema-Utilidade/blob/main/outro-lado-painel-exibicao/manifest.json`

1. Adicione o manifesto como extensão no perfil do Owlbear Rodeo.
2. Ative a extensão na sala.
3. O Mestre abre a ação, seleciona um arquivo `.html`, confere a prévia e publica.
4. Os jogadores recebem o documento atual. Ao ocultar ou remover, suas telas voltam ao preto.

## Arquitetura

- `src/app.js`: identificação do papel e interfaces do Mestre/Jogador.
- `src/background.js`: sincronização persistente, validação de remetentes e transferência segmentada.
- `src/storage.js`: armazenamento local com IndexedDB, incluindo preferências de enquadramento.
- `src/layout.js`: normalização e aplicação da escala e posição do HTML.
- `src/validation.js`: validação do arquivo e limite de tamanho.
- `src/transfer.js`: SHA-256, codificação UTF-8 e segmentação dos bytes.
- `src/protocol.js`: identificadores e reconhecimento das confirmações.
- `src/sandbox.js`: política de conteúdo e iframe isolado.

O estado público e pequeno da publicação fica nos metadados da sala. O HTML não é gravado nos metadados: o conteúdo fica no IndexedDB do Mestre e é transferido em blocos de 10 KiB pelo `OBR.broadcast`, com confirmação por bloco e repetição em caso de falha. O SDK oficial é `@owlbear-rodeo/sdk` 3.1.0.

## Limites e disponibilidade

O limite do documento é 2 MiB (UTF-8). Arquivos grandes são divididos em blocos menores que o limite de 16 KiB do Broadcast. Imagens e fontes incorporadas como `data:` são mantidas; recursos externos HTTPS podem ser usados conforme a política do documento. Caminhos relativos para arquivos que não foram enviados junto com o HTML não podem ser resolvidos automaticamente; prefira documentos autocontidos.

O processo `background_url` mantém a transferência funcionando depois que a janela do painel é fechada, enquanto o Owlbear e a conexão do Mestre permanecem ativos. Sem um serviço externo de armazenamento, não existe uma cópia remota do documento que possa ser entregue quando o dispositivo do Mestre estiver totalmente desconectado. Um novo participante poderá recuperar a publicação assim que o processo de fundo do Mestre voltar a estar conectado.

A publicação é conteúdo compartilhado, não um segredo. A interface administrativa e os comandos de alteração são exclusivos do papel `GM`; as solicitações dos jogadores servem apenas para recuperar a versão publicada.

## Ajuste do enquadramento

O Mestre pode ajustar a escala e a posição horizontal/vertical da própria prévia. Cada jogador dispõe de um botão **AJUSTAR TELA** sobre a exibição, com os mesmos controles e ações para centralizar ou reiniciar. Essas preferências são locais e independentes: o ajuste de uma pessoa não altera a tela dos outros participantes. As configurações ficam salvas no IndexedDB do dispositivo e continuam após fechar e reabrir a extensão. A faixa de escala é de 50% a 200%, e o deslocamento horizontal/vertical vai de -50% a +50% da área de exibição. O conteúdo do arquivo HTML não é modificado; apenas o iframe é reposicionado e redimensionado.

## Isolamento do HTML

O conteúdo é carregado em um `iframe` interno com `sandbox="allow-scripts"`, sem `allow-same-origin`, sem permissões de câmera/microfone/clipboard, sem pop-ups e sem navegação superior. O documento tem uma CSP que permite CSS/JS inline e recursos HTTPS/data/blob necessários à interface, mas bloqueia objetos e submissões de formulários. Como o iframe tem origem opaca, o código não pode ler o DOM, o armazenamento ou a API da aplicação principal.

## Desenvolvimento e testes

Requer Node.js 20 ou superior para executar a suíte:

- `npm test`
- `npm run check`

A suíte inclui testes unitários e uma simulação de transferência real entre dois processos de fundo (um Mestre e um Jogador), incluindo confirmação de cada pacote e verificação do SHA-256. O GitHub Actions executa `npm test` e `npm run check`. Uma validação final dentro de uma sala hospedada real do Owlbear ainda depende de dois usuários conectados; esse cenário não pode ser simulado pelo ambiente de build.
