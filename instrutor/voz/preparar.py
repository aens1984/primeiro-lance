"""Baixa e prepara os arquivos da voz neural do instrutor em instrutor/dist/voz/ (cerca de 59 MB, não versionados).

Uso: pip install onnx && python instrutor/voz/preparar.py [pasta-de-downloads]
O modelo é guardado em 16 bits (metade do tamanho) e volta a 32 bits quando é carregado.
O modelo e os dados do eSpeak vão como texto em base64, porque a hospedagem da página só serve formatos comuns da web.
"""
import base64, hashlib, io, json, shutil, sys, tarfile, urllib.request
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

AQUI = Path(__file__).resolve().parent
SAIDA = AQUI.parent / "dist" / "voz"
CACHE = Path(sys.argv[1]) if len(sys.argv) > 1 else AQUI / ".tools"
PIPER = "https://huggingface.co/rhasspy/piper-voices/resolve/21413ff6fd1e18dd66ab111ba5f0b111d8a7f55c/pt/pt_BR/cadu/medium/pt_BR-cadu-medium"
FONTES = {
    "cadu.onnx": (PIPER + ".onnx", "sha256", "d5a662e3f606d5a49dd29ba9ce90c304ae45dd9543f8b0c773bcb0de282499de"),
    "cadu.json": (PIPER + ".onnx.json", "sha256", "28c27ae86debf5e304176c5be533bbb3a483e456f42272eeb7dbfede48dae741"),
    "onnxruntime-web.tgz": ("https://registry.npmjs.org/onnxruntime-web/-/onnxruntime-web-1.31.1.tgz", "sha512",
                            "5GeH+bWQ+HxM10z7erGlsWqryrwMbSvm/1tkIsKTT48g0fI19VXVVC435t4t7VsPdSQeS7NmuZPXrQ73k82URw=="),
    "espeak-phonemizer.tgz": ("https://registry.npmjs.org/espeak-phonemizer/-/espeak-phonemizer-0.2.0.tgz", "sha512",
                              "799DEY0UCwjF+Jyax+hWCeJDxdlkREnL51Xm02KPsIDA7ckoxYFYA9lypOng2AIQYrRq3himyi0vdqOKEGzqnQ=="),
}


def baixar(nome):
    url, tipo, esperado = FONTES[nome]
    arquivo = CACHE / nome
    if not arquivo.exists():
        print("Baixando", nome)
        with urllib.request.urlopen(url) as r:
            arquivo.write_bytes(r.read())
    dados = arquivo.read_bytes()
    h = hashlib.new(tipo, dados)
    if esperado not in (h.hexdigest(), base64.b64encode(h.digest()).decode()):
        arquivo.unlink()
        sys.exit(f"{nome}: o conteúdo não confere com o esperado; rode de novo.")
    return dados


def reduzir(dados):
    modelo = onnx.load_from_string(dados)
    grafo, pesos, conversoes = modelo.graph, [], []
    for t in grafo.initializer:
        if t.data_type == TensorProto.FLOAT and np.prod(t.dims) > 256:
            pesos.append(numpy_helper.from_array(numpy_helper.to_array(t).astype(np.float16), t.name + "_h"))
            conversoes.append(helper.make_node("Cast", [t.name + "_h"], [t.name], to=TensorProto.FLOAT))
        else:
            pesos.append(t)
    nos = list(grafo.node)
    del grafo.initializer[:], grafo.node[:]
    grafo.initializer.extend(pesos)
    grafo.node.extend(conversoes + nos)
    return modelo.SerializeToString()


def escrever(nome, dados):
    destino = SAIDA / nome
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_bytes(dados)


def escrever_texto(nome, dados, parte=18_000_000):  # múltiplo de 3: cada parte é um base64 completo
    for i in range(0, len(dados), parte):
        escrever(f"{nome}.{i // parte + 1}.txt", base64.b64encode(dados[i:i + parte]))


CACHE.mkdir(parents=True, exist_ok=True)
shutil.rmtree(SAIDA, ignore_errors=True)
modelo = reduzir(baixar("cadu.onnx"))
escrever_texto("cadu.onnx", modelo)
escrever("cadu.json", baixar("cadu.json"))

with tarfile.open(fileobj=io.BytesIO(baixar("onnxruntime-web.tgz"))) as t:
    ler = lambda nome: t.extractfile("package/" + nome).read()
    escrever("ort.wasm.bundle.min.mjs", ler("dist/ort.wasm.bundle.min.mjs").replace(b"//# sourceMappingURL=ort.wasm.bundle.min.mjs.map", b""))
    escrever("ort-wasm-simd-threaded.wasm", ler("dist/ort-wasm-simd-threaded.wasm"))

with tarfile.open(fileobj=io.BytesIO(baixar("espeak-phonemizer.tgz"))) as t:
    ler = lambda nome: t.extractfile("package/" + nome).read()
    escrever("espeak/LICENSE.txt", ler("LICENSE"))
    for nome in ("THIRD_PARTY_NOTICES.md", "dist/espeak.mjs", "dist/constants.mjs", "dist/version.mjs", "dist/wasm/espeak-ng.mjs", "dist/wasm/espeak-ng.wasm"):
        escrever("espeak/" + nome, ler(nome))
    # só o português: dos 5,6 MB de dicionários ficam 0,8 MB
    lista, tudo, partes, arquivos = json.loads(ler("dist/data/manifest.json")), ler("dist/data/data.data"), [], {}
    for nome, a in lista["data"]["files"].items():
        if nome in ("pt_dict", "lang/roa/pt", "lang/roa/pt-BR") or "/" not in nome and not nome.endswith("_dict"):
            arquivos[nome] = {"offset": sum(map(len, partes)), "length": a["length"]}
            partes.append(tudo[a["offset"]:a["offset"] + a["length"]])
    lista["data"].update(files=arquivos, totalBytes=sum(map(len, partes)))
    lista["voices"], lista["russianVoices"] = ["pt", "pt-br"], []
    lista.pop("ru")
    escrever("espeak/dist/data/manifest.json", json.dumps(lista).encode())
    escrever_texto("espeak/dist/data/data", b"".join(partes))

print("Tamanho do modelo (ARQUIVOS em src/leitor.js):", len(modelo))
print("Pronto:", SAIDA, f"({sum(f.stat().st_size for f in SAIDA.rglob('*') if f.is_file()) / 1e6:.1f} MB)")
