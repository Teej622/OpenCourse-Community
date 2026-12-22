"""Black-box test. Run after cargo build. OC_TEST_DATABASE_URL MUST be empty/disposable."""
import hashlib
import json
import os
import secrets
import subprocess
import tempfile
import uuid
from contextlib import contextmanager
from http.client import HTTPConnection
from pathlib import Path

SERVER = Path(__file__).resolve().parents[1]
TOKEN = secrets.token_hex(24)
LOGIN = dict(email="admin@example.org",username="admin", password=secrets.token_hex(16), device="First")
MEMBER = dict(email="reader@example.org",username="reader", password=secrets.token_hex(16))


@contextmanager
def run(directory):
    env = {k: v for k, v in os.environ.items()
           if not k.startswith(("OC_", "DATABASE_URL"))}
    env.update(OC_KEY_PATH=str(Path(directory)/"test.key"), OC_SETUP_TOKEN=TOKEN, OC_BIND="127.0.0.1:0", OC_INSECURE_HTTP="1",
               OC_STATIC_DIR=str(SERVER.parent/"web"))
    if os.getenv("OC_TEST_DATABASE_URL"):
        env["DATABASE_URL"] = os.environ["OC_TEST_DATABASE_URL"]
    proc = subprocess.Popen([SERVER / "target/debug/opencourse"], cwd=directory,
                            env=env, stdout=subprocess.PIPE, text=True)
    try:
        address = proc.stdout.readline().strip().split()[-1]

        def request(path, status=200, method="GET", data=None, cookie="", headers=None):
            conn = HTTPConnection(address, timeout=15)
            h = {"Content-Type": "application/json", "Cookie": cookie, "X-OpenCourse": "1"}
            h.update(headers or {})
            body = json.dumps(data) if data is not None else None
            conn.request(method, "/api/v1/" + path, body, h)
            r = conn.getresponse()
            payload = r.read()
            conn.close()
            assert r.status == status, (path, r.status, payload)
            if status == 200:
                obj = json.loads(payload)
                if path in ("setup", "login","signup"):
                    cookie = r.getheader("Set-Cookie")
                    assert "HttpOnly" in cookie and "SameSite=Strict" in cookie
                    return obj, cookie.split(";")[0]
                return obj

        yield request
    finally:
        proc.terminate()
        proc.wait(timeout=10)


with tempfile.TemporaryDirectory() as tmp:
    with run(tmp) as api:
        assert api("status") == {"initialized": False, "setup_available": True, "signup":True}
        api("signup",403,"POST",MEMBER)
        api("me", 401)
        api("setup", 403, "POST", LOGIN)
        setup = dict(LOGIN, setup_token=TOKEN)
        api("setup", 403, "POST", setup, headers={"X-OpenCourse": "0"})
        admin, a = api("setup", 200, "POST", setup)
        assert admin["admin"] and api("me", cookie=a) == admin
        api("setup", 409, "POST", dict(setup, username="other"))
        assert api("status")["initialized"]
        api("signup",200,"POST",dict(MEMBER,username="third"))
        api("admin/policy",204,"PATCH",dict(signup=False),a)
        api("signup",403,"POST",dict(MEMBER,username="extra"))
        user = api("admin/users", 200, "POST", MEMBER, a)
        api("login", 401, "POST", dict(MEMBER, password="wrong-password"))
        reader, b = api("login", 200, "POST", MEMBER)
        assert user["id"] == reader["id"] and not reader["admin"]
        api("admin/users", 403, cookie=b)
        api("me", 401, cookie=b, headers={"X-OpenCourse-User": admin["id"]})
        assert len(api("admin/users", cookie=a)) == 3
        assert api("profile",cookie=b)["email"]==MEMBER["email"]
        path="admin/users/"+reader["id"]
        api(path+"/access",403,"PATCH",dict(repos=False),b)
        api(path+"/access",204,"PATCH",dict(repos=False),a)
        assert not api("profile",cookie=b)["repos"]
        api("forgot",204,"POST",dict(username="reader"))
        assert any(m["requested"] for m in api("admin/users",cookie=a))
        api(path+"/reset",503,"POST",{"action":"approve"},a)
        api(path+"/reset",204,"POST",{"action":"deny"},a)
        url = "local"
        scope = hashlib.sha256((url + "#intro").encode()).hexdigest()
        path = "library/" + scope
        c = dict(format=1, title="Sample", id="intro", version="1.0.0", units=[])
        item = dict(key=scope, url=url, c=c, sha256="local")
        snapshot = dict(courseId="intro", version="1.0.0",
                        layout=[["a", [["b", ["q1", "q2"]]]]],
                        settings=dict(sound=True, quiet=False),
                        wifi=dict(v=1, best=1, run=None, runs=[], stats={}, game=dict(bonus=10)),
                        journal=dict(epoch=str(uuid.uuid4()), compacted=0, events=[]))
        body = dict(base=0, scope=scope, snapshot=snapshot)
        api("sync",403,"POST",dict(body,scope="b"*64),b)
        first = api("sync", 200, "POST", body, b)
        assert first["revision"] == 1 and first["snapshot"] == snapshot
        assert api("sync", 200, "POST", body, b) == first
        assert api("sync", cookie=a) == []
        api(path, 400, "PUT", dict(item, key="bad"), b)
        api(path, 204, "PUT", item, b)
        api(path, 204, "PUT", item, b)
        assert api("library", cookie=a) == []
        manage="admin/users/"+reader["id"]+"/courses/"+scope
        api(manage,204,"POST",dict(action="block"),a)
        api(path,403,cookie=b)
        api("sync",403,"POST",body,b)
        api(manage,204,"POST",dict(action="allow"),a)
        api(path, 404, cookie=a)
        api(path, 204, "DELETE", cookie=a)
        assert api("library", cookie=b) == [dict(key=scope, title="Sample", version="1.0.0")]
    with run(tmp) as api:
        assert api(path, cookie=b) == item
        api(path, 204, "DELETE", cookie=b)
        assert api("library", cookie=b) == []
        assert api("sync", 200, "POST", dict(body, snapshot=None), b) == first
        second, d = api("login", 200, "POST", MEMBER)
        assert len(api("devices", cookie=d)) == 2
        api("devices/" + second["device_id"], 204, "DELETE", cookie=b)
        api("me", 401, cookie=d)
        account = "admin/users/" + reader["id"]
        api(account, 204, "PATCH", {"disabled": True}, a)
        api("me", 401, cookie=b)
        api("login", 401, "POST", MEMBER)
        api(account, 204, "PATCH", {"disabled": False}, a)
        api("me", 401, cookie=b)
        if not os.getenv("OC_TEST_DATABASE_URL"):
            # Model a delivered one-time link without contacting an email provider.
            import sqlite3, time
            token=str(uuid.uuid4())+str(uuid.uuid4())
            with sqlite3.connect(Path(tmp)/"opencourse.db") as conn:
                email=conn.execute("SELECT email FROM oc_profile WHERE user_id=?",(admin["id"],)).fetchone()[0]
                assert LOGIN["email"] not in email
                conn.execute("UPDATE oc_profile SET token=?,expires=? WHERE user_id=?",
                    (hashlib.sha256(token.encode()).hexdigest(),int(time.time())+600,admin["id"]))
            conn.close()
            change=dict(token=token,password=secrets.token_hex(18))
            api("reset",204,"POST",change)
            api("reset",400,"POST",change)
            api("me",401,cookie=a)
            _,a=api("login",200,"POST",dict(LOGIN,password=change["password"]))
        prior=change["password"] if not os.getenv("OC_TEST_DATABASE_URL") else LOGIN["password"]
        api("password",204,"POST",dict(current=prior,password=LOGIN["password"]),a)
        api("me",401,cookie=a)
        _,a=api("login",200,"POST",LOGIN)
        api("logout", 204, "POST", {}, a)
        api("me", 401, cookie=a)
print("Account, session, persistence and library tests passed")
