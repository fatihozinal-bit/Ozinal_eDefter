#!/usr/bin/env python3
"""TEFAS'tan tüm fonların son birim fiyatını alır ve fon/fiyatlar.json dosyasına yazar.

Biçim: {"d": "YYYY-MM-DD", "u": "...Z", "f": {"KOD": [fiyat, "YYYY-MM-DD", "Fon adı"], ...}}
Dosyada kişisel veri yoktur: listede tüm fonlar bulunur, hangi fonu tuttuğunuz görünmez.
Uygulama (index.html) bu dosyayı okur ve yalnız elinizdeki fonların fiyatını kendi verinize yazar.
"""
import datetime as dt
import http.cookiejar
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = "https://www.tefas.gov.tr"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
HEAD = {
    "User-Agent": UA,
    "X-Requested-With": "XMLHttpRequest",
    "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
    "Origin": ROOT,
    "Referer": ROOT + "/TarihselVeriler.aspx",
    "Accept": "application/json, text/javascript, */*; q=0.01",
}
KINDS = ("YAT", "EMK", "BYF")  # yatırım fonları, emeklilik (BES) fonları, borsa yatırım fonları
opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def read(req, tries=3):
    for i in range(tries):
        try:
            with opener.open(req, timeout=90) as r:
                return r.read()
        except Exception as e:  # ağ hatasında birkaç kez dene
            print(f"  deneme {i + 1}: {e}", file=sys.stderr)
            if i == tries - 1:
                raise
            time.sleep(5 * (i + 1))


def fetch(kind, start, end):
    body = urllib.parse.urlencode({
        "fontip": kind, "sfontur": "", "fonkod": "", "fongrup": "",
        "bastarih": start.strftime("%d.%m.%Y"), "bittarih": end.strftime("%d.%m.%Y"),
        "fonturkod": "", "fonunvantip": "",
    }).encode()
    raw = read(urllib.request.Request(ROOT + "/api/DB/BindHistoryInfo", data=body, headers=HEAD))
    try:
        return json.loads(raw.decode("utf-8")).get("data") or []
    except ValueError:
        raise SystemExit(f"TEFAS {kind}: beklenmeyen yanıt: {raw[:300]!r}")


def discover():
    """Servis adresi değişmişse bakım için: sayfanın ve betiklerinin kullandığı adresleri kayda yazar."""
    import re
    for root in (ROOT, "https://www.fundturkey.com.tr"):
        for path, data in (("/TarihselVeriler.aspx", None), ("/api/DB/BindHistoryInfo", {"fontip": "YAT", "fonkod": "KLU", "bastarih": "20.11.2026", "bittarih": "30.11.2026"})):
            req = urllib.request.Request(root + path, data=urllib.parse.urlencode(data).encode() if data else None, headers=dict(HEAD, Origin=root, Referer=root + "/TarihselVeriler.aspx") if data else {"User-Agent": UA})
            try:
                with opener.open(req, timeout=60) as r:
                    body, code = r.read(), r.status
            except urllib.error.HTTPError as e:
                body, code = e.read(), e.code
            except Exception as e:
                print(f"[keşif] {root}{path}: {e}")
                continue
            print(f"[keşif] {root}{path}: HTTP {code}, {len(body)} bayt: {body[:400]!r}")
    for page in ("/TarihselVeriler.aspx", "/", "/FonKarsilastirma.aspx"):
        try:
            with opener.open(urllib.request.Request(ROOT + page, headers={"User-Agent": UA}), timeout=60) as r:
                html, final = r.read().decode("utf-8", "replace"), r.geturl()
        except Exception as e:
            print(f"[keşif] {page}: {e}")
            continue
        print(f"[keşif] {page} -> {final} ({len(html)} bayt)")
        srcs = re.findall(r'<script[^>]+src="([^"]+)"', html)
        print("[keşif] betikler:", srcs[:40])
        texts = [("sayfa", html)]
        for src in srcs[:40]:
            url = urllib.parse.urljoin(final, src)
            if urllib.parse.urlparse(url).netloc.endswith("tefas.gov.tr"):
                try:
                    with opener.open(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=60) as r:
                        texts.append((src, r.read().decode("utf-8", "replace")))
                except Exception as e:
                    print(f"[keşif] {src}: {e}")
        for name, t in texts:
            hits = sorted(set(re.findall(r'["\'`]((?:https?://[^"\'`\s]*)?/?api/[A-Za-z0-9_/.\-]+)', t)))
            if hits:
                print(f"[keşif] {name}: {hits[:60]}")
            for m in re.finditer(r'(?i)(fontip|bastarih|fonkod|FIYAT)', t):
                print(f"[keşif] {name} …{t[max(0, m.start() - 160):m.end() + 160]!r}")
                break


def main(out):
    read(urllib.request.Request(ROOT + "/TarihselVeriler.aspx", headers={"User-Agent": UA}))  # oturum çerezi
    today_tr = (dt.datetime.now(dt.timezone.utc) + dt.timedelta(hours=3)).date()
    start = today_tr - dt.timedelta(days=10)
    funds = {}
    for kind in KINDS:
        try:
            rows = fetch(kind, start, today_tr)
        except urllib.error.HTTPError as e:
            print(f"TEFAS servisi {e.code} döndü; adres değişmiş olabilir")
            discover()
            raise SystemExit(1)
        print(f"{kind}: {len(rows)} satır")
        for r in rows:
            code = str(r.get("FONKODU") or "").strip().upper()
            try:
                price = float(r.get("FIYAT") or 0)
                day = dt.datetime.fromtimestamp(int(r["TARIH"]) / 1000, dt.timezone.utc).date().isoformat()
            except (TypeError, ValueError, KeyError):
                continue
            if not code or price <= 0:
                continue
            if code not in funds or funds[code][1] < day:
                funds[code] = [round(price, 6), day, str(r.get("FONUNVAN") or "").strip()]
    if len(funds) < 100:
        raise SystemExit(f"Beklenenden az fon geldi ({len(funds)}); dosya değiştirilmedi")
    data = {"d": max(v[1] for v in funds.values()),
            "u": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "f": dict(sorted(funds.items()))}
    try:
        with open(out, encoding="utf-8") as fh:
            old = json.load(fh)
    except (OSError, ValueError):
        old = None
    if old and old.get("f") == data["f"]:
        print("Fiyatlar değişmemiş")
        return
    os.makedirs(os.path.dirname(out) or ".", exist_ok=True)
    with open(out, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(funds)} fon yazıldı, son fiyat günü {data['d']}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "fon/fiyatlar.json")
