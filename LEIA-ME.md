# ALEXTOOLS

Aplicativo web responsivo com 17 ferramentas gratuitas. Abra `index.html` para ver o catálogo. No Mac, dê dois cliques em `INICIAR.command` para abrir em localhost, necessário para microfone e gravação de tela.

## Ferramentas

- Vídeo: recortar trechos locais e salvar quadros como PNG.
- Imagem: conversor, compressor, recorte, remoção de fundo de retratos com MODNet, retoque manual por clonagem e ampliação 2× com Swin2SR.
- Áudio: gravador de voz, editor para corte/junção e exportação WAV.
- Texto: formatador e contador de palavras/caracteres.
- Outros: gerador local de senhas, ilustrações SVG, QR Code, gravador de tela e editor de PDF.

O processamento dos seus arquivos é feito no navegador. Os modelos MODNet, Swin2SR e Whisper são gratuitos e rodam no navegador. Na primeira utilização, o app baixa a biblioteca e os pesos dos modelos; eles ficam no cache local do navegador. O recorte e a ampliação podem levar mais tempo em celulares. O retoque de objetos é um pincel manual de clonagem. QR Code e edição de PDF carregam bibliotecas gratuitas pela internet no primeiro uso. Para os modelos locais, use o app servido em localhost ou HTTPS; abrir o HTML com duplo clique pode bloquear módulos de IA e o acesso ao microfone/tela.

## Instalar no celular

Publique a pasta em HTTPS, abra o endereço no celular e escolha **Adicionar à Tela de Início** (iPhone/Safari) ou **Instalar app** (Android/Chrome). O manifesto e o service worker estão configurados para instalação PWA.
