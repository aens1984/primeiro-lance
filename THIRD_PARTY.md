# Licenças e créditos

O código do Primeiro Lance é distribuído sob GNU GPL versão 3, em [LICENSE](LICENSE). Componentes de terceiros conservam suas licenças.

| Componente | Uso | Licença / fontes |
| --- | --- | --- |
| Stockfish 19 | Motor de xadrez no Android | GPL v3; [projeto oficial](https://github.com/official-stockfish/Stockfish), [licença incluída](work/android/COPYING.txt). Fontes e rede correspondentes ao APK em `Stockfish-19-fontes.zip` na mesma Release; receita em `work/android/stockfish-build.ps1`. |
| Stockfish.js 19.0.2 (lite, single-thread) | Motor de xadrez do Instrutor, no navegador | GPL v3; [licença](instrutor/vendor/stockfish-COPYING.txt). Binário sem alterações do pacote npm `stockfish@19.0.2`; fontes em [nmrugg/stockfish.js](https://github.com/nmrugg/stockfish.js/tree/v19.0.2). |
| Voz Piper `pt_BR-cadu-medium` | Voz neural do Instrutor | Modelo de [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices/tree/main/pt/pt_BR/cadu/medium), treinado com dados CC0 segundo o cartão do modelo. Pesos convertidos para 16 bits por `instrutor/voz/preparar.py`. |
| eSpeak NG, por `espeak-phonemizer` 0.2.0 | Texto em fonemas, para a voz neural | GPL v3; binário do pacote npm, com os dados reduzidos ao português. Fontes: [espeak-ng/espeak-ng](https://github.com/espeak-ng/espeak-ng), revisão `724808c`. |
| ONNX Runtime Web 1.31.1 | Execução da voz neural no navegador | MIT; [microsoft/onnxruntime](https://github.com/microsoft/onnxruntime). Binário sem alterações do pacote npm. |
| Peças "cburnett" | Desenho das peças do Instrutor | Colin M.L. Burnett; extraídas de [chessground 9.2.1](https://github.com/lichess-org/chessground), GPL v3 ou posterior. |
| chess.js | Regras e validação de lances | BSD de duas cláusulas; [licença](work/chess-LICENSE.txt). |
| PDF.js | Extração de PDFs | Apache 2.0; [licença](work/pdf-LICENSE.txt). |
| Tesseract.js / Tesseract | OCR local | Apache 2.0; [licença](work/tesseract-LICENSE.txt). Fontes: [Tesseract.js](https://github.com/naptha/tesseract.js), [Tesseract](https://github.com/tesseract-ocr/tesseract), [tessdata_fast](https://github.com/tesseract-ocr/tessdata_fast). |

Os avisos existentes nos arquivos de terceiros e as licenças incorporadas ao HTML devem ser preservados. Distribuições com Stockfish devem fornecer os fontes necessários para gerar o binário distribuído, incluindo eventuais alterações e rede NNUE usada. A chave privada de assinatura do APK não é distribuída.
