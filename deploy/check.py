"""Probe a disposable server before and after restart. Never run against real accounts."""
import json
import os
import sys
from urllib.request import Request, urlopen

origin = "http://127.0.0.1:" + str(int(os.environ["OC_PORT"]))
action = sys.argv[1]
if action not in ("setup", "login"):
    raise ValueError("Expected setup or login")

def request(path, payload=None):
    req = Request(origin + path,
                  data=json.dumps(payload).encode() if payload else None,
                  headers={"Content-Type": "application/json", "X-OpenCourse": "1"})
    with urlopen(req, timeout=15) as response:
        return response.read()

if request("/health") != b"ok" or b"OpenCourse" not in request("/"):
    raise RuntimeError("Health or web root unavailable")
if json.loads(request("/api/v1/status"))["initialized"] != (action == "login"):
    raise RuntimeError("Unexpected database state")
data = dict(email="ci@example.org",username="ci_admin", password=os.environ["OC_SMOKE_PASSWORD"])
if action == "setup":
    data["setup_token"] = os.environ["OC_SETUP_TOKEN"]
user = json.loads(request("/api/v1/" + action, data))
if user["username"] != data["username"] or user["admin"] is not True:
    raise RuntimeError("Wrong account")
