"""Initialize local service authentication without displaying credentials."""
import re
import secrets
from pathlib import Path

from dotenv import dotenv_values, set_key

root = Path(__file__).resolve().parent
python_env = root / ".env"
node_env = root.parent / "backend" / ".env"
if not node_env.exists():
    raise SystemExit("Configure backend/.env first.")
if not python_env.exists():
    python_env.write_bytes((root / ".env.example").read_bytes())

files = [python_env, node_env]
values = [dotenv_values(path, interpolate=False) for path in files]
tokens = {v.get("AI_SERVICE_TOKEN") for v in values if v.get("AI_SERVICE_TOKEN")}
if len(tokens) > 1:
    raise SystemExit("Internal tokens differ. Check both .env files.")
token = next(iter(tokens), None) or secrets.token_hex(32)
if not re.fullmatch(r"[A-Za-z0-9._~-]{32,256}", token):
    raise SystemExit("Use a random URL-safe service token of 32–256 characters.")
for path, settings in zip(files, values):
    if not settings.get("AI_SERVICE_TOKEN"):
        set_key(path, "AI_SERVICE_TOKEN", token, quote_mode="never")
    if path == node_env and not settings.get("AI_SERVICE_URL"):
        set_key(path, "AI_SERVICE_URL", "http://127.0.0.1:8000", quote_mode="never")
print("Internal service token configured. Restart both servers.")
