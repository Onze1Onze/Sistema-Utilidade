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

O SDK do Owlbear não expõe uma propriedade genérica de opacidade em Item; a propriedade nativa de visibilidade é booleana. A extensão mantém o item visível enquanto a opacidade cai linearmente no shader local e só define `visible = false` no final. Para revelar, define `visible = true` e aumenta a opacidade linearmente.

O shader SkSL está escrito diretamente em `background.js`. Cada cliente cria seu próprio Effect local usando o horário de início compartilhado nos metadados do item. O blend mode `SRC` substitui a amostra de cena pelo resultado com alfa reduzido, em vez de sobrepor uma cópia semitransparente à cena original.

Não há painel, configurações, sliders, áudio, prévias, bibliotecas de efeitos ou arquivos de efeitos externos. O único recurso de imagem é o ícone da própria extensão.

A API de Effects do Owlbear é experimental e local; a renderização deve ser validada em uma sala real.
