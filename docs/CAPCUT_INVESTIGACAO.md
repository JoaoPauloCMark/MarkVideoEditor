# Como o CapCut funciona — investigação e reimplementação no MarkEdit

Investigação feita em 01/12/2026 sobre o **CapCut 9.1.0.3879 (Windows)** instalado nesta máquina.

## Método e limites

- **Clean-room:** extraímos *comportamento e modelo de dados*, nunca código, assets ou marca. Os Termos do CapCut proíbem descompilar o app, então **nada foi descompilado**. Todo o código do MarkEdit foi escrito do zero.
- **Fontes de evidência (somente leitura):**
  1. nomes, tamanhos e tipos dos arquivos instalados em `%LOCALAPPDATA%\CapCut\Apps\9.1.0.3879`;
  2. arquivos de configuração e recursos em texto que acompanham o app (`Resources\…\*.json`);
  3. os **19 projetos do próprio usuário** (`User Data\Projects\…\draft_content.json`), lidos por um script que resume a estrutura sem imprimir caminhos nem textos pessoais.
- **REA:** a instalação foi bloqueada pelas regras de permissão do agente, então a investigação usou ferramentas comuns de leitura, seguindo o método dos REA-Prompts: evidência para cada conclusão, separando **Fato** de **Inferência**.

## 1. Arquitetura do aplicativo

| # | Conclusão | Tipo | Evidência |
|---|---|---|---|
| A1 | A interface é Qt 6 com QML. | Fato | `Qt6Core.dll`, `Qt6Gui.dll`, `Qt6Quick.dll`, `Qt6Qml.dll`, pastas `QtQml`, `QtQuick` |
| A2 | O motor de edição/render é próprio, num módulo enorme. | Fato / Inferência | `VECreator.dll` (236 MB), `videoeditor.dll` (63 MB), `cccreator.dll` (150 MB) |
| A3 | Decodificação e codificação usam FFmpeg; há encoder AV1. | Fato | `avcodec-61.dll`, `avformat-61.dll`, `avfilter-10.dll`, `SvtAv1Enc.dll` |
| A4 | Efeitos são grafos de shaders na GPU com lógica em Lua. | Fato | `Resources`: 239 `.frag`, 203 `.vert`, 222 `.xshader`, 269 `.lua`, 98 `.scene` |
| A5 | IA local (legendas automáticas, recortes): OpenVINO + SDK de fala. | Fato / Inferência | `openvino.dll`, `speechsdk.dll`, `Resources\models`, `tts`, `lvop_intelligent_crop` |
| A6 | Painéis web embutidos (Chromium) e UI multiplataforma da ByteDance. | Fato | pasta `cef`, `lynx.dll`, `quickjs_cache` |
| A7 | Limite de 40 trilhas de vídeo. | Fato | `commonSetting.ini`: `video_track_limit = 40` |

## 2. Modelo de dados do projeto (`draft_content.json`)

| # | Conclusão | Tipo | Evidência |
|---|---|---|---|
| D1 | O projeto é JSON puro, com **tempo em microssegundos**. | Fato | `"duration":296800000` (= 296,8 s) |
| D2 | `tracks[]` (tipos `video`, `audio`, `sticker`, …) contêm `segments[]`. | Fato | 19 projetos, 35 segmentos |
| D3 | **Modelo normalizado:** o segmento aponta para um material principal (`material_id`) e para materiais extras (`extra_material_refs`: velocidade, fundo, transição, animação, mapeamento de canais…), guardados em `materials{}`. | Fato | `extra_material_refs` com 7 referências por segmento de vídeo |
| D4 | Cada segmento separa o trecho do arquivo (`source_timerange`) da posição na timeline (`target_timerange`). Velocidade = razão entre os dois. | Fato | campos dos segmentos |
| D5 | Transformação do clipe: `clip {alpha, flip{horizontal,vertical}, rotation, scale{x,y}, transform{x,y}}`. | Fato | exemplo de segmento |
| D6 | Camadas: várias trilhas de vídeo com `track_render_index` 0, 1, 2 (sobreposição / picture-in-picture). | Fato | valores observados 0, 1, 2 |
| D7 | **Keyframes** por propriedade (`KFTypePositionX/Y`, `KFTypeScaleX`, `KFTypeRotation`), cada um com `time_offset`, `values[]`, `curveType` e pontos de controle (`left_control`, `right_control`). | Fato | `common_keyframes` |
| D8 | **Fundo do quadro** (`canvases`): `type` (`canvas_color`…), `blur`, `color`, `image`. | Fato | material `canvases` |
| D9 | **Velocidade** (`speeds`): `mode` + `curve_speed` → constante ou **curva**. | Fato | material `speeds` |
| D10 | **Transição** fica no segmento *anterior* ao corte, com `duration` e `is_overlap`. Padrão observado: ≈ 0,47 s. | Fato | `"duration":466666,"is_overlap":false` |
| D11 | **Batidas** (`beats`): `enable_ai_beats`, `gear` (densidade), `user_beats` (marcações manuais), `ai_beats` (análise da música). | Fato | material `beats` |
| D12 | Áudio: `audio_fades` (in/out), `loudnesses` (normalização), `vocal_separations`. | Fato | materiais |
| D13 | Modos de mesclagem: tela, escurecer, clarear, sobrepor, luz forte, luz suave, subexposição linear, subexposição de cor, superexposição de cor, multiplicar. | Fato | `Resources\MixMode\MixMode.json` (`nameId`) |
| D14 | Ajustes de cor: brilho, contraste, saturação, temperatura, tom, realces, sombras, desbotar, nitidez, vinheta, granulação, HSL, curvas, rodas de cor, LUT. | Fato | pastas em `Resources\DefaultAdjustBundle`, `Curves`, `PrimaryWheel`, `lut` |

## 3. O que foi reimplementado no MarkEdit

| Recurso do CapCut | Como o CapCut modela | Como o MarkEdit faz | Onde |
|---|---|---|---|
| Keyframes com curvas | D7 | Keyframes por propriedade (posição, zoom, rotação, opacidade, volume; no texto: escala). Curvas Linear, Suave, Acelerar, Desacelerar e Constante. O tempo é guardado no **tempo do arquivo**, então sobrevive a cortes, divisões e mudança de velocidade. Botão ◆ / tecla **K**. | `js/anim.js` (`KF`) |
| Sobreposição (PiP) | D6 | Trilha "Sobrepor" com posição livre e sub-faixas automáticas quando clipes se cruzam. Mover entre principal e sobreposição. Arrastar e dar zoom (rodinha) direto no vídeo. | `store.js`, `engine.js`, `timeline.js` |
| Modos de mesclagem | D13 | Mesmos modos via `globalCompositeOperation`, mais "Diferença". "Subexposição linear" não existe no canvas e foi deixada de fora. | `engine.js` (`BLEND_MODES`) |
| Chroma key | (recurso `Resources\Chroma`) | Shader WebGL próprio: distância de crominância (Cb/Cr) + suavização + remoção de reflexo. Conta-gotas para escolher a cor. | `anim.js` (`Chroma`) |
| Fundo do quadro | D8 | Nenhum / Cor / **Desfoque** (o próprio vídeo ampliado e borrado atrás). "Aplicar a todos". | `engine.js` (`blurBackdrop`) |
| Curvas de velocidade | D9 | Predefinições próprias (Montagem, Herói, Bala, Salto, Flash in/out) e intensidade. Tabela de integração: tempo da timeline → tempo do arquivo. | `anim.js` (`Speed`) |
| Batidas automáticas | D11 | Energia do áudio a 100 Hz → novidade espectral → tempo por autocorrelação → rastreamento por programação dinâmica. Densidade "Todas"/"Metade", marcações manuais (**M**), encaixe magnético e "Sincronizar" (clipes trocam nas batidas). | `anim.js` (`Beats`), `media.js` |
| Congelar quadro | — | Captura o quadro do cursor como foto de 3 s, inserida no meio do clipe, com o mesmo enquadramento. | `app.js` (`freezeFrame`) |
| Extrair áudio | D12 | O som do vídeo vai para a trilha de áudio e o clipe fica mudo. | `store.js` (`extractAudio`) |

## 4. Não implementado (e por quê)

- **Legendas automáticas, remoção de fundo por IA, reenquadramento inteligente, voz (TTS):** dependem de modelos de IA (A5). Seria preciso empacotar modelos próprios ou usar serviços externos.
- **Efeitos e transições do catálogo do CapCut:** são assets proprietários (A4). Os do MarkEdit são próprios.
- **Máscaras, LUTs, curvas de cor, rodas de cor, reverso:** viáveis, ficam como próximos passos. O reverso é caro no navegador, porque exige decodificar o vídeo inteiro.

## 5. Como verificar

Os testes automatizados rodam no Chrome e cobrem:
- interpolação dos keyframes e da curva;
- navegação entre keyframes;
- chroma: fundo verde removido e sujeito preservado;
- mesclagem;
- arrastar no vídeo;
- fundo desfocado em 9:16;
- curva de velocidade (duração e reprodução);
- batidas: 120 BPM detectado num metrônomo de 120 BPM e fotos terminando na batida;
- congelar, extrair áudio, desfazer/refazer;
- exportação MP4 e restauração após recarregar.
