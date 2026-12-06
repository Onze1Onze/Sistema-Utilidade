# Cortina Cinematográfica — Owlbear Rodeo

Extensão independente do repositório Sistema-Utilidade. Adiciona um comando contextual para ocultar/revelar objetos selecionados com um fade linear sincronizado e sons locais.

## Instalação

Manifesto:
https://raw.githubusercontent.com/Onze1Onze/Sistema-Utilidade/main/cortina-cinematografica/manifest.json

No Owlbear Rodeo: Extras → Extensions → Add. Cole o manifesto e ative a extensão na sala.

## Uso

1. Selecione um ou mais objetos no mapa.
2. Abra o menu de contexto do objeto.
3. Use **Ocultar com fade** ou **Revelar com fade**.
4. Ajuste as durações e o áudio pela ação **Cortina Cinematográfica** na barra superior.

O menu nativo do Owlbear continua intacto. Para ter o fade, use o comando contextual da extensão; ocultar pelo comando nativo do Owlbear continua sendo imediato.

## Configuração

- Duração ao revelar: 100 a 6000 ms.
- Duração ao ocultar: 100 a 6000 ms.
- Um único efeito: fade linear de opacidade, sem easing, ruído, varredura ou glitch.
- Áudio de ocultação e revelação pode ser ligado/desligado e tem volume ajustável.

As opções são armazenadas nos metadados da sala e sincronizadas entre os participantes. A transição de cada item é armazenada temporariamente nos metadados do próprio item, incluindo ID, sentido, duração e horário inicial. Cada cliente cria um Effect local para executar o mesmo fade a partir do horário compartilhado.

## Como funciona

A propriedade visible=false faz um item deixar de ser desenhado imediatamente; o modelo de Item do Owlbear não inclui uma propriedade genérica de opacidade. Por isso a extensão mantém o item visível durante a transição e só grava visible=false quando o tempo termina. Ao revelar, grava visible=true junto com o estado de transição e remove o efeito ao final.

O shader lê a cena na camada POST_PROCESS e calcula uma opacidade linear usando o uniform interno `time` do Owlbear. O Effect usa blend mode `SRC` para substituir a amostra processada em vez de sobrepô-la à cena original com o padrão `SRC_OVER`. Isso é importante porque uma amostra semitransparente da própria cena sobreposta à cena original neutraliza visualmente o fade.

A animação é calculada na GPU; o SDK não envia atualizações por frame.

## Compatibilidade e limitações

- Usa @owlbear-rodeo/sdk 3.1.0.
- Os Effects customizados do Owlbear são documentados como experimentais e locais; por isso o efeito é reconstruído individualmente em cada cliente.
- Navegadores podem bloquear áudio reproduzido por eventos recebidos sem gesto do usuário. Os botões de teste na ação ajudam a verificar a permissão de áudio no navegador.
- A extensão só registra o comando de contexto quando o usuário é Mestre.
- O efeito utiliza a área de pós-processamento vinculada aos limites do item; a renderização final ainda depende do comportamento do renderer do Owlbear e deve ser validada em uma sala real.
- Objetos que já estejam ocultos não recebem uma animação de ocultação; são revelados pelo comando contextual.

## Ativos de áudio e licenças

Os dois arquivos OGG foram incorporados ao repositório a partir da biblioteca de efeitos sonoros de Barty-Bart/motion-graphics. A documentação da biblioteca declara esses ativos como CC0 1.0 e permite redistribuição.

- assets/audio/whoosh.ogg: “Swoosh v2”, migoreng1 via Freesound, CC0; https://freesound.org/people/migoreng1/sounds/786514/
- assets/audio/reveal.ogg: efeito de maximizar da Kenney Interface Sounds, CC0; https://kenney.nl/assets/interface-sounds

Consulte LICENSES.md para os créditos e termos.

## Testes

Execute `node --test` na raiz do repositório. Os testes cobrem normalização das configurações, limites de duração, criação de metadados de transição e progresso linear do fade-in/fade-out.
