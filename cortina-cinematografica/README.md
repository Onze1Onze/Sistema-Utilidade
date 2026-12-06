# Cortina Cinematográfica — Owlbear Rodeo

Extensão mínima para alternar a visibilidade dos objetos selecionados com um fade linear de 700 ms.

## Instalação

Manifesto:
https://raw.githubusercontent.com/Onze1Onze/Sistema-Utilidade/main/cortina-cinematografica/manifest.json

No Owlbear Rodeo: Extras → Extensions → Add. Cole o manifesto e ative a extensão na sala.

## Uso

1. Selecione um ou mais objetos.
2. Abra o menu de contexto.
3. Clique em **Alternar visibilidade com fade**.

Se todos os objetos selecionados estiverem visíveis, a extensão os oculta. Se algum estiver oculto, revela todos os selecionados.

## Implementação

O SDK do Owlbear não expõe opacidade genérica em Item; a propriedade nativa de visibilidade é booleana. A extensão mantém o item visível durante o fade linear e só define `visible = false` no final. Para revelar, define `visible = true` e aumenta a opacidade linearmente.

O shader SkSL é escrito diretamente em `background.js`. O Effect é local a cada cliente e precisa copiar exatamente `position`, `rotation`, `scale` e `visible` do objeto original. Esses valores alimentam o uniform interno `modelView`, que é usado por `scene.eval()` para amostrar a cena na posição correta do objeto. Sem essa transformação, a amostra pode vir de uma região vazia e o efeito aparece como um bloco preto.

O Effect usa a camada `POST_PROCESS`, `blendMode SRC` e zIndex compatível com a camada original. Não há painel, configurações, sliders, áudio, prévias, bibliotecas de efeitos ou arquivos de efeitos externos. O único recurso visual externo é o ícone da extensão.

A API de Effects do Owlbear é experimental e local; a renderização deve ser validada em uma sala real.
