# Cortina Cinematográfica — Owlbear Rodeo

Extensão mínima para alternar a visibilidade de objetos selecionados com fade linear de 700 ms.

## Instalação

Manifesto:
https://raw.githubusercontent.com/Onze1Onze/Sistema-Utilidade/main/cortina-cinematografica/manifest.json

No Owlbear Rodeo: Extras → Extensions → Add. Cole o manifesto e ative a extensão na sala.

## Uso

1. Selecione um ou mais objetos.
2. Abra o menu de contexto.
3. Clique em **Alternar visibilidade com fade**.

Se todos os objetos selecionados estiverem visíveis, a extensão os oculta. Se algum estiver oculto, revela os objetos ocultos.

## Implementação

O fade de tokens e Props do tipo IMAGE é feito diretamente na textura: cada cliente cria uma cópia local da imagem, preserva seu canal alfa e atualiza a opacidade em intervalos curtos. O objeto original só tem a visibilidade alterada ao iniciar e concluir a transição.

A implementação não usa shaders, efeitos POST_PROCESS, sobreposição de tela ou recursos gráficos externos. Isso evita que o processamento da cena cubra o mapa com um retângulo preto. As cópias são locais e não são salvas na cena.

Imagens que não possam ser processadas pelo navegador usam uma troca simples de visibilidade, sem overlay. Objetos que não são imagens também alternam diretamente, pois o SDK não fornece opacidade genérica para esses tipos.

Todos os participantes precisam estar com a extensão ativa para renderizar a transição localmente.
