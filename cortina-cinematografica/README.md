# Cortina Cinematográfica — Owlbear Rodeo

Extensão independente do repositório Sistema-Utilidade. Adiciona um comando contextual para ocultar/revelar objetos selecionados com efeitos visuais sincronizados e sons locais.

## Instalação

Manifesto:
https://raw.githubusercontent.com/Onze1Onze/Sistema-Utilidade/main/cortina-cinematografica/manifest.json

No Owlbear Rodeo: Extras → Extensions → Add. Cole o manifesto e ative a extensão na sala.

## Uso

1. Selecione um ou mais objetos no mapa.
2. Abra o menu de contexto do objeto.
3. Use **Ocultar com efeito** ou **Revelar com efeito**.
4. Ajuste durações, efeitos e áudio pela ação **Cortina Cinematográfica** na barra superior.

O menu nativo do Owlbear continua intacto. Para ter animação, use o comando contextual fornecido por esta extensão; ocultar pelo comando nativo do Owlbear continua sendo imediato.

## Configuração

- Duração ao revelar: 100 a 6000 ms.
- Duração ao ocultar: 100 a 6000 ms.
- Efeitos independentes por direção: Dissolver, Dissolução orgânica, Varredura, Glitch digital e Expansão radial.
- Áudio de ocultação e revelação pode ser ligado/desligado e tem volume ajustável.

As opções são armazenadas nos metadados da sala e sincronizadas entre os participantes. A transição de cada item é armazenada temporariamente nos metadados do próprio item, incluindo ID, sentido, duração e horário inicial. Cada cliente usa um efeito local, para que os itens originais e seus dados continuem sob autoridade do Owlbear.

## Como funciona

A propriedade visible=false faz um item deixar de ser desenhado imediatamente; o modelo de Item do Owlbear não inclui uma propriedade genérica de opacidade. Por isso a extensão não tenta animar o item depois que ele já foi ocultado. Ao esconder, mantém o item visível durante a animação e só grava visible=false quando o tempo termina. Ao revelar, grava visible=true junto com o estado de transição e remove o efeito ao final.

Os efeitos são Effect locais do Owlbear, anexados ao item e executados na camada POST_PROCESS. O shader recebe o conteúdo da cena e calcula o progresso usando o uniform interno `time` do Owlbear, com início e duração sincronizados pelos metadados. Isso mantém a animação na GPU, sem enviar atualizações por frame pelo SDK. Áudio também é reproduzido localmente em cada navegador.

## Compatibilidade e limitações

- Usa @owlbear-rodeo/sdk 3.1.0.
- Os efeitos customizados do Owlbear são documentados como experimentais e locais; por isso o efeito é reconstruído individualmente em cada cliente.
- Navegadores podem bloquear áudio reproduzido por eventos recebidos sem gesto do usuário. Os botões de teste na ação ajudam a verificar a permissão de áudio no navegador.
- A extensão só registra o comando de contexto quando o usuário é Mestre.
- Objetos que já estejam ocultos não podem receber animação de ocultação novamente; são revelados pelo novo comando.

## Ativos de áudio e licenças

Os dois arquivos OGG foram incorporados ao repositório a partir da biblioteca de efeitos sonoros de Barty-Bart/motion-graphics. A documentação da biblioteca declara esses ativos como CC0 1.0 e permite redistribuição.

- assets/audio/whoosh.ogg: “Swoosh v2”, migoreng1 via Freesound, CC0; https://freesound.org/people/migoreng1/sounds/786514/
- assets/audio/reveal.ogg: efeito de maximizar da Kenney Interface Sounds, CC0; https://kenney.nl/assets/interface-sounds

Consulte LICENSES.md para os créditos e termos.

## Testes

Execute node --test na raiz do repositório. Os testes cobrem normalização das configurações, limites de duração, criação de metadados de transição e progresso sincronizado.