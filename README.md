# MarkEdit — editor de vídeo

Editor de vídeo leve e moderno, no estilo do CapCut. Roda como **app de desktop**: janela própria, sem barra de navegador, com ícone na Área de Trabalho e no Menu Iniciar. Os arquivos não saem do seu computador.

## Instalação

Não precisa instalar Node, npm nem nenhum programa: o MarkEdit é só HTML, CSS e JavaScript.

**Requisitos:** Windows 10 ou 11 com o Microsoft Edge (já vem no Windows).

1. Baixe o projeto:
   ```
   git clone https://github.com/JoaoPauloCMark/MarkVideoEditor.git
   ```
   (ou use **Code → Download ZIP** no GitHub e extraia a pasta).
2. Dentro da pasta, dê dois cliques em **`Instalar atalhos.bat`**. Ele cria o atalho **MarkEdit** na Área de Trabalho e no Menu Iniciar.
3. Abra o MarkEdit pelo atalho. Para abrir sem criar atalhos, use **`Abrir MarkEdit.bat`**.

O app abre numa janela própria, usando o motor do Edge, com um perfil separado do seu navegador. Seus projetos ficam salvos no seu próprio computador.

- Se baixou o ZIP, o Windows pode avisar que o `.bat` veio da internet. Clique em **Mais informações → Executar assim mesmo**.
- Se mover a pasta de lugar, rode o `Instalar atalhos.bat` de novo para atualizar o atalho. Os projetos não se perdem.
- **Outros sistemas (macOS, Linux):** abra o `index.html` no Google Chrome ou no Microsoft Edge. Tudo funciona igual, e os projetos ficam salvos no próprio navegador.
- Para remover os atalhos: `powershell -ExecutionPolicy Bypass -File tools\markedit.ps1 -Remover`.

## Projetos (rascunhos)

O app abre numa **tela inicial**, como a do CapCut, com todos os seus projetos.

- **Criar projeto** começa do zero. Também dá para arrastar vídeos e fotos para a tela inicial: o projeto é criado já com eles.
- Tudo é **salvo sozinho** como rascunho, enquanto você edita. O botão ⌂ no canto superior esquerdo volta para a tela inicial.
- No menu **⋯** de cada projeto: abrir, renomear, duplicar, **salvar cópia em arquivo** e excluir.
- **Onde ficam:** neste computador, na pasta de dados do app (`%LOCALAPPDATA%\MarkEdit\Perfil`). As mídias importadas são guardadas uma vez só, mesmo quando vários projetos as usam.
- **Cópia em arquivo (.markedit):** um arquivo único com o projeto e as mídias, salvo na pasta que você escolher. Serve para backup ou para levar a outro PC. Para abrir, use **Abrir cópia** na tela inicial (ou arraste o arquivo para ela).
- Apertar **F5** no editor reabre o mesmo projeto.

## O que dá para fazer

| Área | Recursos |
|---|---|
| **Mídia** | Importar vídeos, fotos e músicas (botão, ou arrastar para a janela). Adicionar à linha do tempo, colocar numa camada ou extrair o áudio, direto do card. |
| **Linha do tempo** | Como no CapCut: **camadas** acima da trilha principal (quantas quiser) para vídeos, fotos, textos e efeitos, mais a trilha de áudio. **Seleção múltipla** (Ctrl + clique ou arrastar uma caixa no vazio), **clipe composto** (agrupar vários itens num clipe só), arrastar **entre camadas**, aparar, dividir, duplicar, desfazer/refazer, zoom (Ctrl + roda) e **menu do botão direito** em qualquer item. |
| **Transições** | 16 transições renderizadas na GPU: Dissolver, Fade para preto, Fade para branco, Desfoque, Zoom in/out, Girar, Empurrar, Deslizar, Chicote, Cortina, Círculo, Flash, Glitch, Pixelizar e Partículas. **Arraste** do painel até o corte entre dois clipes. |
| **Animações** | Como no CapCut: **Entrada** (14), **Saída** (14) e **Combo** (9, durante o clipe todo), com prévia animada ao passar o mouse. **Arraste** até qualquer clipe ou use a aba Animação do inspetor. Na linha do tempo, uma faixa azul mostra onde cada animação acontece. |
| **Efeitos de vídeo** | 19 efeitos que ficam numa camada e valem para **tudo o que está abaixo dela**: fades do/para preto e branco, Flash e Zoom no ritmo da música, Luz quente, Tremor, Desfoque, Foco central, Glitch, Separação RGB, Pixelizar, Contorno neon, VHS, Filme antigo, Cinema, Espelho e Caleidoscópio. Botões rápidos **Fade no início** e **Fade no final**. |
| **Filtros e ajustes** | 12 filtros, mais brilho, contraste, saturação, matiz, desfoque e vinheta. |
| **Keyframes** | Anime posição, zoom, rotação, opacidade e volume (◆ ou tecla **K**), com curvas de suavização. |
| **Sobrepor** | Vídeo ou foto numa camada acima da trilha principal (a de cima aparece na frente). O clipe entra no mesmo tamanho que teria na trilha principal; a camada só não precisa ser contínua: pode haver espaços entre os itens, mas eles não se encavalam. Modos de mesclagem e **chroma key** (fundo verde/azul, com conta-gotas). |
| **Áudio** | **Extrair áudio** de qualquer vídeo: vira um arquivo WAV na biblioteca e vai para a trilha de áudio. Também há volume, fades, batidas automáticas (sincronizar cortes com a música) e download do áudio. |
| **Formatos** | 16:9, 9:16 (Reels/TikTok), 1:1, 4:3 e 4:5, com fundo desfocado opcional. |
| **Exportar** | MP4 (H.264/AAC) ou WebM, em 480p, 720p ou 1080p. |

## Camadas

As camadas ficam acima da trilha principal e aceitam **vídeos, fotos, textos e efeitos** misturados. A camada de cima aparece na frente, e um efeito vale para tudo o que está abaixo dele. Para um texto não ser afetado por um efeito, deixe o texto numa camada acima.

- **Da biblioteca e dos painéis:** arraste um vídeo, foto, estilo de texto ou efeito até uma camada. Uma caixa azul mostra onde ele vai cair.
- **Clicando:** o item entra na frente de tudo o que já existe naquele trecho.
- **Da trilha principal:** arraste o clipe para cima, até uma camada. Para voltar, arraste-o de novo até a trilha principal.
- **Nova camada:** solte acima da camada mais alta ou clique no **+** à esquerda. Uma camada vazia pode ser removida pelo **×** que aparece ao passar o mouse no ícone dela.
- Se soltar em cima de outro item, o novo vai para o espaço livre mais próximo na mesma camada.

## Seleção múltipla

- **Ctrl + clique** (ou Shift + clique) põe ou tira um item da seleção.
- **Arraste no espaço vazio** da linha do tempo para desenhar uma caixa: tudo o que ela tocar fica selecionado.
- **Ctrl + A** seleciona tudo; **Esc** tira a seleção.
- Arraste qualquer item selecionado para **mover todos juntos**. Os clipes da trilha principal ficam no lugar, porque ela é sequencial. **Delete** apaga todos.
- Um clique simples no vazio tira a seleção e leva o cursor até ali. Para arrastar o cursor, use a régua.

## Clipe composto (agrupar)

Junta vários itens da linha do tempo num **clipe só**, como no CapCut. Ele se move, corta, divide e ganha efeitos, filtros, velocidade e animações como um clipe comum.

- **Agrupar:** selecione os itens (Ctrl + clique ou caixa) e aperte **Ctrl + G** (ou Alt + G), o botão **Agrupar** da barra ou *Criar clipe composto* no botão direito.
  - Com clipes da trilha principal, o clipe composto entra no lugar deles. Os clipes que estão entre os selecionados vão junto.
  - Sem clipes da trilha principal, ele vai para uma camada, com o fundo transparente.
  - O tempo e a imagem continuam iguais. Um item que começa antes do primeiro clipe principal do grupo, ou que passa do fim dele, fica de fora.
- **Editar o que está dentro:** clique duas vezes no clipe composto, ou use *Editar conteúdo* no painel à direita. A linha do tempo passa a mostrar só o conteúdo dele, com a barra **Voltar** em cima. Para voltar, use essa barra ou **Esc** (sem nada selecionado). O clipe composto cresce ou encolhe junto com o conteúdo.
- **Desagrupar:** **Ctrl + Shift + G**, o botão **Desagrupar** ou *Desfazer clipe composto* no botão direito. Os itens voltam para os mesmos lugares. Se o clipe composto foi aparado, o trecho escondido é cortado. Ajustes feitos no próprio clipe composto (zoom, filtro, velocidade, animação) não passam para os itens.
- Dá para colocar um clipe composto dentro de outro. A barra **Voltar** mostra o caminho e leva a qualquer nível.
- Um efeito dentro do clipe composto vale só para o que está dentro dele.

## Mexer direto na prévia

- **Clique** num vídeo, foto ou texto na prévia para selecionar; **arraste** para mudar de lugar.
- **Cantos:** arraste uma das alças dos cantos para aumentar ou diminuir (a partir do centro).
- **Girar:** arraste a bolinha abaixo do item; ela encaixa em 0°, 90° e 180°.
- A rodinha do mouse sobre o item selecionado também muda o tamanho. Com keyframes, as alças criam ou atualizam o keyframe no cursor.

## Interface ajustável

- **Arraste as divisórias** entre os painéis e acima da linha do tempo para mudar os tamanhos. Eles ficam salvos. Duplo clique numa divisória volta ao tamanho padrão.
- **Clique de novo no item ativo** da barra lateral para recolher o painel esquerdo e ganhar espaço.
- O botão ▦ na barra superior restaura o layout padrão.
- **Prévia HD / média / leve** (barra do player): deixa a edição fluida em computadores mais simples, sem afetar o vídeo exportado.

## Atalhos

| Tecla | Ação |
|---|---|
| Espaço | Reproduzir / pausar |
| S | Dividir no cursor |
| K | Keyframe no cursor |
| M | Marcar batida na música |
| Delete | Excluir os itens selecionados |
| Ctrl + A | Selecionar tudo |
| Ctrl + clique | Pôr ou tirar um item da seleção |
| Ctrl + G | Agrupar num clipe composto |
| Ctrl + Shift + G | Desagrupar o clipe composto |
| Clique duplo no clipe composto | Editar o que está dentro (Esc volta) |
| Ctrl + Z / Ctrl + Y | Desfazer / refazer |
| Ctrl + D | Duplicar |
| ← → | Avançar ou voltar 1 quadro (com Shift: 1 segundo) |
| Home / End | Ir para o início / fim |
| + / − | Zoom da linha do tempo |
| Shift + roda | Rolar as trilhas na vertical (quando há muitas camadas) |
| Botão direito | Menu do clipe (extrair áudio, congelar, keyframe…) |

## Bom saber

- **A exportação acontece em tempo real:** um vídeo de 1 minuto leva cerca de 1 minuto.
- **Formatos de entrada:** o app abre o que o Edge consegue reproduzir (MP4/H.264, WebM, MP3, WAV, M4A, JPG, PNG, WebP…). Alguns `.mov` do iPhone (HEVC) podem precisar ser convertidos para MP4.
- **Novo projeto** abre um projeto em branco; o atual continua nos rascunhos. **Excluir** um projeto (na tela inicial) apaga o rascunho e as mídias que só ele usa. Os arquivos originais no seu computador nunca são afetados.
- **Desempenho:** só os vídeos perto do cursor ficam carregados na memória. Transições e efeitos rodam na placa de vídeo (WebGL).

## Versão Electron (instalador .exe)

A pasta `electron/` traz uma versão empacotável com Electron. Ela lê os vídeos direto do disco, sem copiar, e gera um instalador com `npm install` + `npm run dist`.

**Ela é opcional** e o uso normal não precisa dela. Em PCs com o *Smart App Control* do Windows ligado, ela não abre: o Windows bloqueia DLLs do Electron que não têm assinatura digital (`ffmpeg.dll`, `vk_swiftshader.dll`). Para distribuí-la nesses PCs, é preciso assinar o app com um certificado de assinatura de código.

## Estrutura

```
index.html            página do editor
css/styles.css        visual compacto (tema claro e escuro)
js/
  utils.js            utilitários, modais, menus
  icons.js            ícones SVG
  desktop.js          integração com a versão Electron
  store.js            estado do projeto, desfazer/refazer, ações de edição
  anim.js             keyframes, curvas de velocidade, batidas e chroma key
  fx.js               transições e efeitos na GPU (shaders WebGL)
  persist.js          rascunhos (vários projetos) e cópia em arquivo .markedit
  media.js            importação, miniaturas, forma de onda, extração de áudio (WAV)
  engine.js           reprodução e renderização (canvas + Web Audio)
  timeline.js         linha do tempo
  panels.js           painéis laterais e inspetor de propriedades
  export.js           exportação (MediaRecorder)
  layout.js           painéis redimensionáveis
  projects.js         tela inicial com os projetos
  app.js              inicialização, player e atalhos
tools/markedit.ps1    abre o app / cria e remove os atalhos
electron/             versão Electron (main.js, preload.js)
build/                ícones do app
docs/                 investigação sobre o CapCut
```

