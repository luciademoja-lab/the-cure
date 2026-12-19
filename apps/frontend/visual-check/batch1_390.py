"""
Verifica visiva del Batch 1 a 390 px, sullo SHA finale, tutta in locale.
L'app compilata, Supabase e il server di Elayra sono serviti da Playwright con dati inventati:
nessuna rete vera, nessun modello, nessuna spesa.
"""
import base64, json, mimetypes, os, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

DIST = Path(sys.argv[1])
OUT = Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)
APP, SUPA, API = "http://app.fake", "http://supabase.fake", "http://api.fake"

def b64(d):
    return base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip("=")

NOW = int(time.time())
USER = {"id": "11111111-1111-4111-8111-111111111111", "aud": "authenticated", "role": "authenticated",
        "email": "prova@example.test", "user_metadata": {"nickname": "Prova"}, "app_metadata": {"provider": "email"},
        "factors": [], "created_at": "2026-12-19T10:00:00Z"}
TOKEN = ".".join([b64({"alg": "HS256", "typ": "JWT"}),
                  b64({"sub": USER["id"], "aud": "authenticated", "role": "authenticated", "exp": NOW + 3600,
                       "aal": "aal1", "amr": [{"method": "password", "timestamp": NOW}], "session_id": "s1", "email": USER["email"]}),
                  "firma-finta"])

state = {"guest_left": 3, "messages": [], "imports": 0, "feedback": [], "log": []}
today = time.strftime("%Y-%m-%d")

def j(route, body, status=200):
    route.fulfill(status=status, content_type="application/json", body=json.dumps(body),
                  headers={"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*"})

def handle(route):
    req = route.request
    url = req.url
    if req.method == "OPTIONS":
        return route.fulfill(status=204, headers={"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*"})
    body = {}
    try:
        body = json.loads(req.post_data or "{}")
    except Exception:
        pass
    if url.startswith(APP):
        path = url[len(APP):].split("?")[0]
        f = DIST / path.lstrip("/")
        if not path.startswith("/assets") and not f.is_file():
            f = DIST / "index.html"
        return route.fulfill(status=200, body=f.read_bytes(), content_type=mimetypes.guess_type(str(f))[0] or "text/html")
    if url.startswith(SUPA):
        path = url[len(SUPA):]
        if path.startswith("/auth/v1/token"):
            if body.get("email") == USER["email"] and body.get("password") == "password-fittizia":
                return j(route, {"access_token": TOKEN, "token_type": "bearer", "expires_in": 3600, "expires_at": NOW + 3600, "refresh_token": "r1", "user": USER})
            return j(route, {"error": "invalid_grant", "error_description": "Invalid login credentials"}, 400)
        if path.startswith("/auth/v1/user"):
            return j(route, USER)
        if path.startswith("/rest/v1/rpc/"):
            return j(route, None if "login_note" in path else False)
        return j(route, {})
    if url.startswith(API):
        path = url[len(API):].split("?")[0]
        state["log"].append(f"{req.method} {path}")
        at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        if path == "/api/guest/chat":
            if state["guest_left"] <= 0:
                return j(route, {"error": "basta", "code": "guest_limit"}, 429)
            state["guest_left"] -= 1
            return j(route, {"content": f"[[umore:serena]]\nRisposta fittizia di Elayra numero {3 - state['guest_left']}. Ti ascolto.", "left": state["guest_left"]})
        if path == "/api/me":
            return j(route, {"nickname": "Prova", "onboarded": True, "referralCode": None, "avatarKind": None, "avatarPath": None, "elayraNotes": "",
                             "plan": "free", "usage": {"used": 0, "limit": 300}, "subscription": None, "grants": [], "plans": []})
        if path.startswith("/api/discovery"):
            return j(route, {"visible": ["journal", "diary", "daily-light"], "rewards": [], "level": 0, "locked": [], "lore": False})
        if path == "/api/chat/history":
            return j(route, {"messages": state["messages"]})
        if path == "/api/chat/archive":
            return j(route, {"messages": state["messages"][-1:], "hasMore": False})
        if path == "/api/chat/guest-import":
            if state["messages"]:
                return j(route, {"imported": False})
            state["imports"] += 1
            for m in body.get("messages", []) + [{"role": "assistant", "content": body.get("greeting", "")}]:
                state["messages"].append({"id": str(len(state["messages"])), "role": m["role"], "content": m["content"], "created_at": at})
            return j(route, {"imported": True})
        if path == "/api/chat/greet":
            state["messages"].append({"id": str(len(state["messages"])), "role": "assistant", "content": body.get("content", ""), "created_at": at})
            return j(route, {"ok": True})
        if path == "/api/nudges":
            return j(route, {"nudges": [{"kind": "morning", "page": "daily-light", "day": today}, {"kind": "diary", "page": "diary", "day": today}]})
        if path == "/api/nudges/feedback":
            state["feedback"].append(body)
            return route.fulfill(status=204, headers={"Access-Control-Allow-Origin": "*"})
        if path.startswith("/api/journal"):
            return j(route, {"entries": []})
        if path.startswith("/api/days"):
            return j(route, {"days": [], "hasMore": False})
        if path.startswith("/api/progress"):
            return j(route, {"commitments": {"today": None, "recent": []}})
        return j(route, {})
    # Qualunque altro indirizzo (font, analytics): bloccato, così non esce niente.
    return route.abort()

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="it-IT",
                              reduced_motion="reduce", is_mobile=True, has_touch=True)
    ctx.route("**/*", handle)
    page = ctx.new_page()
    shot = lambda name: page.screenshot(path=str(OUT / f"{name}.png"), full_page=False)

    page.goto(APP + "/")
    page.wait_for_load_state("domcontentloaded")
    page.get_by_role("button", name="Inizia ora").wait_for(timeout=15000)
    shot("0-home")
    page.get_by_role("button", name="Inizia ora").click(no_wait_after=True)
    shot("0b-dopo-inizia")
    page.get_by_label("Ho almeno 18 anni").click(no_wait_after=True)
    for i, text in enumerate(["Mi sento bloccata col lavoro", "Non riesco a dire di no", "Vorrei capire da dove partire"], 1):
        field = page.get_by_label("Scrivi a Elayra")
        field.fill(text)
        field.press("Enter", no_wait_after=True)
        page.get_by_text(f"Risposta fittizia di Elayra numero {i}").wait_for()
    page.get_by_role("region", name="Accedi o crea il tuo account").wait_for()
    page.get_by_text("Per continuare a parlare con me, dimmi chi sei.").scroll_into_view_if_needed()
    shot("1-limite-ospite-e-modulo")
    box = page.get_by_role("region", name="Accedi o crea il tuo account")
    tab = box.get_by_role("tab", name="Ho già un account")
    print("tab box:", tab.bounding_box(), tab.is_visible())
    tab.scroll_into_view_if_needed()
    tab.click(no_wait_after=True)
    box.get_by_label("Email").fill("prova@example.test")
    box.get_by_label("Password").fill("password-fittizia")
    box.scroll_into_view_if_needed()
    shot("2-modulo-accesso-inline")
    box.get_by_role("button", name="Accedi").click(no_wait_after=True)

    page.wait_for_url("**/journal")
    page.get_by_text("Eccoti, Prova.").wait_for(timeout=15000)
    shot("3-ripresa-dopo-accesso")

    page.goto(APP + "/diario")
    page.get_by_text("Oggi hai scritto 3 messaggi a Elayra.").wait_for()
    shot("4-diario-anteprima")

    page.goto(APP + "/journal")
    page.wait_for_timeout(4000)
    shot("5a-ritorno-promemoria-in-chat")
    page.get_by_role("button", name="Chiudi").first.click(no_wait_after=True)
    page.wait_for_timeout(1500)
    page.get_by_role("button", name="Il tuo giorno").click(no_wait_after=True)
    page.get_by_role("region", name="Promemoria").wait_for()
    page.get_by_role("region", name="Promemoria").scroll_into_view_if_needed()
    shot("5-pannello-promemoria")

    print(json.dumps({"imports": state["imports"], "guest_import_calls": state["log"].count("POST /api/chat/guest-import"),
                      "feedback": state["feedback"], "api_calls": len(state["log"])}, ensure_ascii=False))
    browser.close()
