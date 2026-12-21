#!/usr/bin/env python3
"""Build the free "contracts open now" pages from Find a Tender and Contracts Finder.

Standard library only, so it runs on a plain GitHub Actions runner:

    python3 tenders/build.py              # fetch live data, write the pages to the repo root
    python3 tenders/build.py --cache x.json   # reuse / save the raw notices (for testing)

Both sources are open data under the Open Government Licence v3.0.
"""
from __future__ import annotations

import argparse
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from categories import CATEGORIES, GLOBAL_EXCLUDE, GLOBAL_EXCLUDE_BUYER, HUB_SLUG  # noqa: E402
from ocds import CF_API, FTS_API, REGIONS, dedupe, flatten, parse_dt  # noqa: E402

ROOT = os.path.dirname(HERE)
SITE = "https://calmplanstudio.github.io/calm-tools/"
COVER = "https://payhip.com/cdn-cgi/image/format=auto/https://pe56d.s3.amazonaws.com/"
UA = "calm-tools-contract-pages/1.0 (+https://calmplanstudio.github.io/calm-tools/)"
DAYS_BACK = 42          # tender notices published in this window can still be open
CLOSED_DAYS = 30        # "recently closed" window
MIN_INDEX = 3           # fewer open notices than this: page is noindex for that run
MAX_PAGES = 600


# ---------------------------------------------------------------- fetching
def get_json(url: str) -> dict:
    for attempt in range(7):
        time.sleep(0.5)
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            # Find a Tender throttles with 429/503 + Retry-After; Contracts Finder with 403
            if e.code in (429, 503) or (e.code == 403 and "contractsfinder" in url):
                wait = min(int(e.headers.get("Retry-After") or (300 if e.code == 403 else 2 ** (attempt + 2))), 330)
                print(f"  throttled ({e.code}), waiting {wait}s", flush=True)
                time.sleep(wait)
                continue
            if e.code >= 500:
                time.sleep(2 ** attempt)
                continue
            raise
        except (urllib.error.URLError, TimeoutError) as e:
            print(f"  network error {e}, retrying", flush=True)
            time.sleep(2 ** attempt)
    raise RuntimeError(f"gave up: {url}")


def _wanted(rel: dict) -> bool:
    # tender-stage releases, plus anything that ends a tender (award, cancellation) so dedupe drops it
    return bool(rel.get("tag"))


def fetch(source: str, since: datetime) -> list[dict]:
    stamp = since.strftime("%Y-%m-%dT%H:%M:%S")
    if source == "fts":
        # the stages filter on Find a Tender drops most tender notices (checked 21 Dec 2026), so fetch all and filter here
        params = {"limit": 100, "updatedFrom": stamp}
        url = f"{FTS_API}?{urllib.parse.urlencode(params)}"
    else:
        params = {"limit": 100, "publishedFrom": stamp + "Z", "stages": "tender"}
        url = f"{CF_API}?{urllib.parse.urlencode(params)}"
    out, pages = [], 0
    while url and pages < MAX_PAGES:
        data = get_json(url)
        pages += 1
        out.extend((source, r) for r in data.get("releases") or [] if _wanted(r))
        nxt = (data.get("links") or {}).get("next")
        url = nxt if nxt and nxt != url else None
    print(f"{source}: {len(out)} releases from {pages} pages{' (stopped at page cap)' if url else ''}", flush=True)
    return out


STATE_FILE = os.path.join(HERE, "state.json")
STATE: dict = {}


def load_state() -> dict:
    if not STATE and os.path.exists(STATE_FILE):
        with open(STATE_FILE) as f:
            STATE.update(json.load(f))
    return STATE


def save_state():
    with open(STATE_FILE, "w") as f:
        json.dump(STATE, f, indent=1, sort_keys=True)
        f.write("\n")


def load_records(cache: str | None, now: datetime) -> list[dict]:
    raw = None
    if cache and os.path.exists(cache):
        with open(cache) as f:
            raw = json.load(f)
    if raw is None:
        since = now - timedelta(days=DAYS_BACK)
        raw, failed = [], []
        for src in ("fts", "cf"):
            try:
                raw.extend(fetch(src, since))
            except Exception as e:  # noqa: BLE001 - one source down should not stop the other
                print(f"{src} failed: {e}", flush=True)
                failed.append(src)
        if "fts" in failed or not raw:
            raise SystemExit("Find a Tender failed; keeping the existing pages.")
        n_fts = sum(1 for s, _ in raw if s == "fts")
        last = load_state().get("fts_count") or 0
        if last and n_fts < 0.5 * last:
            raise SystemExit(f"Find a Tender returned {n_fts} notices, under half of last run's {last}; keeping the existing pages.")
        STATE["fts_count"] = n_fts
        if cache:
            with open(cache, "w") as f:
                json.dump(raw, f)
    recs = []
    for src, rel in raw:
        try:
            recs.append(flatten(rel, src))
        except Exception:  # noqa: BLE001 - skip one malformed notice
            continue
    return dedupe(recs)


# ---------------------------------------------------------------- matching
def compile_cats():
    for c in CATEGORIES:
        c["_t"] = re.compile(c["title_re"], re.I)
        c["_d"] = re.compile(c["desc_re"], re.I)
        c["_x"] = re.compile(c["exclude"], re.I)


_GX = re.compile(GLOBAL_EXCLUDE, re.I)
_GB = re.compile(GLOBAL_EXCLUDE_BUYER, re.I)


def matches(c: dict, r: dict) -> bool:
    title = r.get("title") or ""
    if _GX.search(title) or _GB.search(r.get("buyerName") or ""):
        return False
    if c["_x"].search(title):
        return False
    if c["_t"].search(title):
        return True
    desc = (r.get("description") or "")[:1500]
    if c["_d"].search(desc) and not c["_x"].search(desc[:300]):
        return True
    cpvs = r.get("cpvCodes") or []
    # CPV alone must be the notice's main code, so big mixed lots do not flood the page
    return bool(cpvs) and any(cpvs[0].startswith(p) for p in c["cpv"])


_REF = re.compile(r"^\s*((ca|id|ref|itt|rfq|t)\s*[-\d/a-z]*\d[-\d/a-z]*\s*[-:]\s*)+", re.I)


def same_key(r: dict) -> tuple:
    t = _REF.sub("", (r.get("title") or "").lower())
    t = re.sub(r"[^a-z0-9]+", " ", t).strip()
    b = re.sub(r"[^a-z0-9]+", "", (r.get("buyerName") or "").lower())[:14]
    return (b, t)


_STOP = {"the", "of", "for", "and", "a", "to", "in", "at", "contract", "tender", "tenders", "services", "service", "provision", "itt"}


def _same(a: tuple, b: tuple) -> bool:
    if a[0] != b[0] or not a[1] or not b[1]:
        return False
    if a[1] == b[1] or a[1] in b[1] or b[1] in a[1]:
        return True
    ta, tb = set(a[1].split()) - _STOP, set(b[1].split()) - _STOP
    return len(ta & tb) / max(1, len(ta | tb)) >= 0.75


def unique(items: list[dict]) -> list[dict]:
    """The same tender is often published twice (on Find a Tender and Contracts Finder, or by the
    buyer and its portal). Keep one, preferring Find a Tender, and note where else it appears."""
    out: list[tuple[tuple, dict]] = []
    for r in items:
        k = same_key(r)
        hit = next((i for i, (kk, _) in enumerate(out) if _same(k, kk)), None)
        if hit is None:
            out.append((k, r))
            continue
        kept = out[hit][1]
        if r["source"] == "Find a Tender" and kept["source"] != "Find a Tender":
            r = {**r, "alsoOn": kept["source"]}
            out[hit] = (k, r)
        elif r["source"] != kept["source"]:
            kept["alsoOn"] = r["source"]
    return [r for _, r in out]


def is_open(r: dict, now: datetime) -> bool:
    dl = parse_dt(r.get("deadline"))
    return r["stage"] == "tender" and r.get("status") in (None, "active", "planned") and bool(dl) and dl > now


def recently_closed(r: dict, now: datetime) -> bool:
    dl = parse_dt(r.get("deadline"))
    return (r["stage"] == "tender" and r.get("status") not in ("cancelled", "withdrawn") and bool(dl)
            and now - timedelta(days=CLOSED_DAYS) <= dl <= now)


# ---------------------------------------------------------------- formatting
def e(s) -> str:
    return html.escape(str(s or ""), quote=True)


def money(v) -> str:
    if v is None or v < 100:  # placeholder values like £0 or £1 mean "not stated"
        return ""
    if v >= 1_000_000:
        x = v / 1_000_000
        return f"£{x:.1f}m".replace(".0m", "m")
    if v >= 10_000:
        return f"£{round(v / 1000):,}k"
    return f"£{v:,.0f}"


def uk_date(dt: datetime, weekday=True) -> str:
    dt = dt.astimezone(LONDON)
    return dt.strftime(("%a " if weekday else "") + "%-d %b %Y")


def uk_long(dt: datetime) -> str:
    return dt.astimezone(LONDON).strftime("%A %-d %B %Y")


try:
    from zoneinfo import ZoneInfo
    LONDON = ZoneInfo("Europe/London")
except Exception:  # noqa: BLE001
    LONDON = timezone.utc


def region_label(r: dict) -> str:
    names = r.get("regionNames") or []
    if not names:
        return "UK-wide or not stated"
    if r.get("regionFromBuyer"):
        return "Buyer based in " + " and ".join(names)
    if len(names) > 2:
        return "Several regions"
    return " and ".join(names)


def clean_desc(s: str | None, n=240) -> str:
    s = re.sub(r"\s+", " ", s or "").strip()
    if len(s) <= n:
        return s
    cut = s[:n].rsplit(" ", 1)[0].rstrip(",;:.-")
    return cut + "…"


def buyer(r: dict) -> str:
    b = re.sub(r"\s+", " ", r.get("buyerName") or "").strip().rstrip(",")
    if b.isupper() and len(b) > 5:
        b = re.sub(r"\b(Nhs|Uk|Cic|Ltd|Plc|Hm)\b", lambda m: m.group(1).upper() if m.group(1) not in ("Ltd",) else "Ltd", b.title())
    return b


def nice_title(t: str | None) -> str:
    t = re.sub(r"\s+", " ", t or "Untitled notice").strip()
    if t.isupper() and len(t) > 12:
        t = t.capitalize()
    return t


def notice_html(r: dict, now: datetime) -> str:
    dl = parse_dt(r["deadline"])
    days = (dl.astimezone(LONDON).date() - now.astimezone(LONDON).date()).days
    left = "closes today" if days <= 0 else ("1 day left" if days == 1 else f"{days} days left")
    soon = ' soon' if days <= 7 else ''
    val = money(r.get("valueAmount"))
    regions = " ".join((c or "")[:3] for c in r.get("regions") or []) or "UK"
    town = r.get("buyerTown")
    by = e(buyer(r) or "Buyer not named") + (f", {e(town.strip().title() if town.isupper() else town.strip())}" if town else "")
    tags = []
    if r.get("suitableForSme") is True:
        tags.append('<span class="tg ok">Marked suitable for small businesses</span>')
    tags.append(f'<span class="tg">{e(r["source"])}{" and " + e(r["alsoOn"]) if r.get("alsoOn") else ""}</span>')
    desc = clean_desc(r.get("description"))
    return (
        f'<li class="tn" data-r="{e(regions)}" data-d="{int(dl.timestamp())}" data-p="{e(r.get("publishedAt") or "")}" data-v="{int(r.get("valueAmount") or 0) if (r.get("valueAmount") or 0) >= 100 else 0}">'
        f'<h3><a href="{e(r["url"])}" rel="nofollow noopener" target="_blank">{e(nice_title(r["title"]))}</a></h3>'
        f'<p class="by">{by}</p>'
        f'<dl><div><dt>Closes</dt><dd>{uk_date(dl)} <span class="left{soon}" data-d="{int(dl.timestamp())}">({left})</span></dd></div>'
        f'<div><dt>Value</dt><dd>{val or "Not stated"}</dd></div>'
        f'<div><dt>Where</dt><dd>{e(region_label(r))}</dd></div></dl>'
        + (f'<p class="ds">{e(desc)}</p>' if desc else "")
        + f'<p class="tags">{"".join(tags)} <a class="go" href="{e(r["url"])}" rel="nofollow noopener" target="_blank">Read the official notice</a></p></li>'
    )


def kit_cta(c: dict) -> str:
    k = c["kit"]
    return (
        '<div class="cta">'
        f'<img src="{COVER}{k["cover"]}" alt="{e(k["name"])} cover" width="120" height="120" loading="lazy">'
        f'<div><h3>Win the work, then look professional on day one</h3>'
        f'<p>Tenders often ask how you will record visits, check quality and invoice. The {e(k["name"])} has the paperwork ready: {e(k["blurb"])} {k["price"]}, instant download.</p>'
        f'<a class="btn" href="https://payhip.com/b/{k["id"]}">See the {e(k["name"])}</a></div></div>'
    )


HOW_TO = """<div class="card guide" id="how">
<h2>How to bid for a public contract as a small business</h2>
<ol>
<li><b>Register free on Find a Tender.</b> Since the Procurement Act 2023 came in on 24 February 2025, most new opportunities in England and Northern Ireland are published on Find a Tender, the government's central digital platform. You only need a supplier account when you want to bid, and it costs nothing. You should never pay to see public sector opportunities.</li>
<li><b>Read the notice, then the documents.</b> The notice links to the buyer's own tender portal (often Proactis, In-Tend, Delta or Atamis), where you download the specification and the questions. Each portal needs its own free account.</li>
<li><b>Check it fits before you write.</b> Look at the location, the start date, the insurance asked for (public liability is the usual one), any DBS checks, and whether the buyer wants one supplier or a framework of several.</li>
<li><b>Price the whole contract.</b> Work out your cost per visit or per hour, add travel, materials and time for the paperwork the buyer asks for, and check the total against the estimated value on the notice.</li>
<li><b>Answer every question with evidence.</b> Short, specific answers with real examples score better than long generic ones. Say how you record visits, deal with complaints and keep people safe.</li>
<li><b>Submit early through the portal.</b> Late bids are usually rejected automatically, even by a minute. Use the portal's clarification messages for any questions before the deadline.</li>
</ol>
<p>Smaller contracts are often the easiest start. If a council advertises a contract worth £30,000 or more including VAT (£12,000 for central government), it must publish the notice on Find a Tender. For most below-threshold contracts in England and Northern Ireland, buyers can't run a separate pass or fail stage on your suitability before inviting tenders (higher-value works and frameworks are exceptions), so a small, new business can bid. Scotland and Wales have their own rules and portals (Public Contracts Scotland and Sell2Wales). Sources: <a href="https://www.gov.uk/government/publications/procurement-act-2023-short-guides/the-procurement-act-2023-a-short-guide-for-suppliers-html">GOV.UK short guide for suppliers</a> and <a href="https://www.gov.uk/government/publications/procurement-act-2023-guidance-documents-define-phase/guidance-below-threshold-contracts-html">below-threshold guidance</a>.</p>
</div>"""

CSS = """<style>
.tl{list-style:none;padding:0;margin:0}
.tn{background:#fff;border:1px solid var(--line);border-radius:14px;padding:16px 18px;margin:0 0 12px}
.tn.gone{opacity:.55}
.hl.gone{text-decoration:line-through}
.stale{background:#fdf0e1;color:#7a3e0c;border-radius:10px;padding:8px 12px;font-size:14px;margin:-6px 0 14px}
.tn h3{font-size:17px;line-height:1.3;margin:0 0 4px}
.tn h3 a{color:var(--ink);text-decoration:none}
.tn h3 a:hover{color:var(--accent);text-decoration:underline}
.tn .by{margin:0 0 10px;color:var(--soft);font-size:15px}
.tn dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:6px 14px;margin:0 0 8px}
.tn dt{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--soft)}
.tn dd{margin:0;font-weight:600;font-size:15px}
.tn .left{font-weight:400;color:var(--soft)}
.tn .left.soon{color:#a5481c;font-weight:600}
.tn .ds{font-size:14px;color:#3b474b;margin:0 0 8px}
.tn .tags{margin:0;font-size:13px;display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center}
.tg{background:var(--tint);border-radius:20px;padding:2px 10px;color:var(--soft)}
.tg.ok{color:var(--accent);font-weight:600}
.tn .go{margin-left:auto;font-weight:600}
.filters{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:0 0 14px}
.updated{display:inline-block;background:var(--tint);color:var(--accent);font-weight:600;font-size:14px;border-radius:20px;padding:4px 12px;margin:0 0 14px}
.closed{font-size:14px;padding-left:18px}
.closed li{margin-bottom:6px}
.guide ol{padding-left:20px}
.guide li{margin-bottom:8px}
.cat-list{list-style:none;padding:0;margin:0}
.cat-list li{border-top:1px solid var(--line);padding:12px 0}
.cat-list li:first-child{border-top:0}
.cat-list b{font-size:17px}
.none{font-weight:600}
@media (max-width:560px){.filters{grid-template-columns:1fr}.tn .go{margin-left:0}}
</style>"""

FRESH = """<script>
(function(){var u=document.querySelector('.updated[data-built]');if(u&&Date.now()/1000-(+u.dataset.built)>3*86400)document.getElementById('stale').classList.remove('hide');
[].forEach.call(document.querySelectorAll('.hl[data-d]'),function(s){if(+s.dataset.d*1000<Date.now())s.classList.add('gone')})})();
</script>"""

JS = """<script>
(function(){var l=document.getElementById('tl');if(!l)return;var items=[].slice.call(l.children),rg=document.getElementById('rg'),so=document.getElementById('so'),ct=document.getElementById('shown');
function run(){var r=rg.value,s=so.value,n=0;items.sort(function(a,b){if(s==='new')return a.dataset.p<b.dataset.p?1:-1;if(s==='val')return(+b.dataset.v)-(+a.dataset.v);if(s==='low'){var x=+a.dataset.v||1e12,y=+b.dataset.v||1e12;return x-y}return(+a.dataset.d)-(+b.dataset.d)});
items.forEach(function(it){var ok=!r||it.dataset.r.split(' ').indexOf(r)>-1||it.dataset.r==='UK';it.hidden=!ok;if(ok)n++;l.appendChild(it)});ct.textContent=n===items.length?'':'Showing '+n+' of '+items.length+' (UK-wide notices are always shown).'}
rg.addEventListener('change',run);so.addEventListener('change',run);
function day(t){var d=new Date(t);d.setHours(0,0,0,0);return d.getTime()}var today=day(Date.now());
[].forEach.call(document.querySelectorAll('.left[data-d]'),function(s){var ms=+s.dataset.d*1000,n=Math.round((day(ms)-today)/864e5),li=s.closest('.tn');
if(ms<Date.now()){s.textContent='(closed)';s.className='left soon';if(li)li.classList.add('gone')}else{s.textContent='('+(n<=0?'closes today':n===1?'1 day left':n+' days left')+')';s.className='left'+(n<=7?' soon':'')}})})();
</script>"""


def head(title, desc, slug, noindex=False):
    url = SITE + slug + ".html"
    return f"""<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
{'<meta name="robots" content="noindex,follow">' if noindex else ''}
<link rel="canonical" href="{url}">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:type" content="website">
<meta property="og:url" content="{url}">
<link rel="stylesheet" href="style.css">
{CSS}
</head>
<body>
<div class="wrap">
<header class="site"><a class="brand" href="index.html">Calm Tools</a><nav><a href="{HUB_SLUG}.html">Contracts</a><a href="free-quote-template-uk.html">Quote</a><a href="index.html#shop">Shop</a></nav></header>
"""


FOOT = """<footer>Data from <a href="https://www.find-tender.service.gov.uk/">Find a Tender</a> and <a href="https://www.contractsfinder.service.gov.uk/">Contracts Finder</a>. Contains public sector information licensed under the <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/">Open Government Licence v3.0</a>. Calm Tools is independent and not connected with the Cabinet Office or any buyer listed. Notices are matched by keyword and code, so a few may be off-topic and some relevant ones may be missed. Always check the dates, value and details on the official notice before you bid.</footer>
</div>
"""


def other_links(cur: str, counts: dict) -> str:
    bits = [f'<a href="{c["slug"]}.html">{e(c["name"])} ({counts[c["slug"]]})</a>' for c in CATEGORIES if c["slug"] != cur]
    return '<p class="noprint" style="font-size:15px">Other trades: ' + " · ".join(bits) + f' · <a href="{HUB_SLUG}.html">All trades</a></p>'


def region_options(items):
    present = sorted({(c or "")[:3] for r in items for c in r.get("regions") or [] if (c or "")[:3] in REGIONS},
                     key=lambda k: REGIONS[k])
    return "".join(f'<option value="{k}">{e(REGIONS[k])}</option>' for k in present)


def build_category(c, open_items, closed_items, counts, now, indexed=True):
    n = len(open_items)
    today = now.astimezone(LONDON).date()
    soon = sum(1 for r in open_items if (parse_dt(r["deadline"]).astimezone(LONDON).date() - today).days <= 14)
    buyers = len({(r.get("buyerName") or "").lower() for r in open_items})
    total = sum(r.get("valueAmount") or 0 for r in open_items if (r.get("valueAmount") or 0) >= 100)
    updated = uk_long(now)
    desc = (f"{n} open UK public sector {c['name'].lower()} contracts from councils, schools, housing and the NHS, "
            f"with buyer, value, deadline and the official link. Free, updated every weekday.")
    parts = [head(c["title"], desc, c["slug"], noindex=not indexed)]
    parts.append(f'<h1>{e(c["h1"])}</h1>')
    parts.append(f'<p class="lede">Open contracts for {e(c["what"])} from UK councils, schools, housing associations, the NHS and other public buyers. '
                 f'Each one links to the official notice, so you can read the documents and bid. Made for sole traders and small firms.</p>')
    parts.append(f'<p class="updated" data-built="{int(now.timestamp())}">Updated {e(updated)}</p><p class="stale hide" id="stale">This list may be out of date. Check the dates on each official notice.</p>')
    parts.append('<div class="stats" style="margin-bottom:18px">'
                 f'<div class="stat"><b>{n}</b><span>open now</span></div>'
                 f'<div class="stat"><b>{soon}</b><span>close in the next 14 days</span></div>'
                 f'<div class="stat"><b>{buyers}</b><span>different buyers</span></div>'
                 + (f'<div class="stat"><b>{money(total)}</b><span>total estimated value, where stated</span></div>' if total else '')
                 + '</div>')
    k = c["kit"]
    parts.append(f'<p class="noprint" style="font-size:15px">Quoting for a contract? Use the <a href="{c["form"]["href"]}">{e(c["form"]["name"])}</a>, free and no sign-up, '
                 f'or get every form in the <a href="https://payhip.com/b/{k["id"]}">{e(k["name"])}</a> for {k["price"]}.</p>')
    if open_items:
        parts.append('<div class="filters noprint"><div><label for="rg">Region</label><select id="rg"><option value="">All regions</option>'
                     + region_options(open_items) + '</select></div><div><label for="so">Sort by</label><select id="so">'
                     '<option value="dl">Closing soonest</option><option value="new">Newest first</option><option value="val">Highest value</option><option value="low">Smallest value first</option></select></div></div>'
                     '<p id="shown" class="hint" style="margin:0 0 8px"></p>')
        parts.append('<ol class="tl" id="tl">' + "".join(notice_html(r, now) for r in open_items) + '</ol>')
    else:
        parts.append(f'<div class="card"><p class="none">No open {e(c["name"].lower())} notices today.</p><p>New notices come out most weekdays. Check back on Monday, or look at the recently closed list below to see which buyers buy this work.</p></div>')
    parts.append(kit_cta(c))
    parts.append(f'<div class="card guide" style="margin-top:18px"><h2>What public buyers usually ask {e(c["who"])} for</h2><p>{c["buyers"]}</p></div>')
    if closed_items:
        lis = []
        for r in closed_items[:15]:
            v = money(r.get("valueAmount"))
            lis.append(f'<li><a href="{e(r["url"])}" rel="nofollow noopener" target="_blank">{e(nice_title(r["title"]))}</a>, {e(buyer(r))}'
                       f'{", " + v if v else ""}. Closed {uk_date(parse_dt(r["deadline"]), weekday=False)}.</li>')
        parts.append('<div class="card" style="margin-top:18px"><h2>Recently closed: buyers to watch</h2>'
                     '<p>These closed in the last 30 days. Contracts often come back for tender every one to five years, so note the buyers in your area and look on their website for a supplier list or "quick quote" register.</p>'
                     f'<ul class="closed">{"".join(lis)}</ul></div>')
    parts.append(HOW_TO)
    parts.append(faq(c))
    parts.append(other_links(c["slug"], counts))
    parts.append(FOOT)
    parts.append(JS if open_items else "")
    parts.append(FRESH)
    parts.append("</body>\n</html>\n")
    return "\n".join(p for p in parts if p)


def faq(c):
    q = [
        (f"Where do councils advertise {c['name'].lower()} contracts?",
         "On Find a Tender, the government's free central digital platform, and for older procurements on Contracts Finder. Many councils also list smaller quotes on their own website or tender portal. This page checks both national services every weekday."),
        ("Do I need to be a limited company to bid?",
         "No. Sole traders can bid for most public contracts. Buyers may ask for insurance, references, accounts or a minimum turnover, so check the tender documents first."),
        ("How do I find contracts near me?",
         "Use the region filter above. Notices marked UK-wide or with no region stay in every view, so open the notice to see where the work is."),
        ("Is this page free?",
         "Yes. No sign-up and no email needed. It is made by Calm Plan Studio, which sells paperwork kits for small UK trades."),
    ]
    return ('<div class="card guide"><h2>Common questions</h2>'
            + "".join(f'<details class="q"><summary>{e(a)}</summary><p>{e(b)}</p></details>' for a, b in q)
            + '</div>')


def build_hub(per, counts, now):
    total = sum(counts.values())
    desc = f"{total} open UK public sector contracts for small trades: cleaning, grounds maintenance, painting, window cleaning, repairs, removals, animal services and tutoring. Free, updated every weekday."
    parts = [head("Council Contracts for Small Trades This Week (UK)", desc, HUB_SLUG)]
    parts.append("<h1>Council and public sector contracts for small trades</h1>")
    parts.append('<p class="lede">Open contracts from UK councils, schools, housing associations and the NHS, sorted by trade. Every notice links to the official listing. Free, no sign-up, updated every weekday morning.</p>')
    parts.append(f'<p class="updated" data-built="{int(now.timestamp())}">Updated {e(uk_long(now))}</p><p class="stale hide" id="stale">This list may be out of date. Check the dates on each official notice.</p>')
    lis = []
    for c in CATEGORIES:
        items = per[c["slug"]]
        top = "".join(f'<br><span class="hint hl" data-d="{int(parse_dt(r["deadline"]).timestamp())}">{e(nice_title(r["title"]))}, {e(buyer(r))}, closes {uk_date(parse_dt(r["deadline"]), weekday=False)}</span>'
                      for r in items[:3])
        lis.append(f'<li><b><a href="{c["slug"]}.html">{e(c["name"])}</a></b>: {counts[c["slug"]]} open{top}</li>')
    parts.append('<div class="card"><ul class="cat-list">' + "".join(lis) + '</ul></div>')
    parts.append(HOW_TO)
    parts.append('<p class="noprint" style="font-size:15px">Free paperwork for trades: <a href="free-quote-template-uk.html">Quote template</a> · <a href="free-invoice-template-uk.html">Invoice template</a> · <a href="index.html#trades">All free forms</a></p>')
    parts.append(FOOT)
    parts.append(FRESH)
    parts.append("</body>\n</html>\n")
    return "\n".join(parts)


def update_sitemap(slugs: list[str], now: datetime):
    """Rewrite this tool's sitemap lines: indexed pages only, lastmod = build date."""
    path = os.path.join(ROOT, "sitemap.xml")
    with open(path) as f:
        lines = f.read().splitlines(keepends=True)
    ours = {HUB_SLUG} | {c["slug"] for c in CATEGORIES}
    keep = [l for l in lines if not any(f"/{x}.html<" in l for x in ours)]
    day = now.astimezone(LONDON).strftime("%Y-%m-%d")
    add = [f"  <url><loc>{SITE}{x}.html</loc><lastmod>{day}</lastmod></url>\n" for x in slugs]
    end = max(i for i, l in enumerate(keep) if "</urlset>" in l)
    with open(path, "w") as f:
        f.write("".join(keep[:end] + add + keep[end:]))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache")
    ap.add_argument("--out", default=ROOT)
    ap.add_argument("--now")
    a = ap.parse_args()
    now = datetime.fromisoformat(a.now) if a.now else datetime.now(timezone.utc)
    recs = load_records(a.cache, now)
    compile_cats()
    per, closed, counts = {}, {}, {}
    for c in CATEGORIES:
        mine = [r for r in recs if r.get("url") and matches(c, r)]
        per[c["slug"]] = unique(sorted([r for r in mine if is_open(r, now)], key=lambda r: r["deadline"]))
        closed[c["slug"]] = unique(sorted([r for r in mine if recently_closed(r, now)], key=lambda r: r["deadline"], reverse=True))
        counts[c["slug"]] = len(per[c["slug"]])
    state = load_state()
    idx = state.setdefault("index", {})
    for c in CATEGORIES:
        st = idx.setdefault(c["slug"], {"indexed": False, "streak": 0})
        # sticky: a noindex page is indexed after MIN_INDEX+ notices on 5 runs in a row;
        # an indexed page goes noindex only after 5 runs in a row with none
        if st["indexed"]:
            st["streak"] = st["streak"] + 1 if counts[c["slug"]] == 0 else 0
            if st["streak"] >= 5:
                st.update(indexed=False, streak=0)
        else:
            st["streak"] = st["streak"] + 1 if counts[c["slug"]] >= MIN_INDEX else 0
            if st["streak"] >= 5:
                st.update(indexed=True, streak=0)
        with open(os.path.join(a.out, c["slug"] + ".html"), "w") as f:
            f.write(build_category(c, per[c["slug"]], closed[c["slug"]], counts, now, st["indexed"]))
    if a.out == ROOT:
        update_sitemap([HUB_SLUG] + [c["slug"] for c in CATEGORIES if idx[c["slug"]]["indexed"]], now)
        save_state()
    with open(os.path.join(a.out, HUB_SLUG + ".html"), "w") as f:
        f.write(build_hub(per, counts, now))
    print(json.dumps({"records": len(recs), "open": counts, "closed": {k: len(v) for k, v in closed.items()}}))


if __name__ == "__main__":
    main()
