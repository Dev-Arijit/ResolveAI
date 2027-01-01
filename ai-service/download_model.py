"""Download a data-only Sentence Transformers snapshot for offline inference."""
from pathlib import Path
import hashlib
import json
import urllib.request
from app.config import load_settings

model = getattr(load_settings(), "embedding_model", "sentence-transformers/all-MiniLM-L6-v2")
folder = Path(__file__).resolve().parent / "data/models" / model
folder.mkdir(parents=True, exist_ok=True)
with urllib.request.urlopen(f"https://huggingface.co/api/models/{model}?blobs=true", timeout=45) as stream:
    info = json.load(stream)
for item in info["siblings"]:
    name = item["rfilename"]
    if name not in {"config.json","config_sentence_transformers.json","modules.json","model.safetensors",
                    "sentence_bert_config.json","tokenizer.json","tokenizer_config.json","special_tokens_map.json",
                    "vocab.txt","1_Pooling/config.json"}:
        continue
    dest = folder / name
    dest.parent.mkdir(exist_ok=True)
    print(name, flush=True)
    if dest.is_file() and dest.stat().st_size == item.get("size") and not item.get("lfs"):
        continue
    with urllib.request.urlopen(f"https://huggingface.co/{model}/resolve/{info['sha']}/{name}", timeout=120) as stream:
        data = stream.read()
    if len(data) != item["size"] or (item.get("lfs") and hashlib.sha256(data).hexdigest() != item["lfs"]["sha256"]):
        raise ValueError("Model file verification failed")
    dest.write_bytes(data)
if not (folder / "model.safetensors").exists():
    raise ValueError("A safetensors model is required.")
(folder / "revision.txt").write_text(info["sha"])
print("Downloaded", model, info["sha"])

