"""Pure logic for UK public tenders: flatten OCDS releases from Find a Tender and
Contracts Finder into one clean record shape, then filter and de-duplicate.

Both sources publish under the Open Government Licence v3.0.
"""
from __future__ import annotations

import re
from datetime import datetime, timezone

FTS_API = "https://www.find-tender.service.gov.uk/api/1.0/ocdsReleasePackages"
CF_API = "https://www.contractsfinder.service.gov.uk/Published/Notices/OCDS/Search"
SOURCES = {"fts": "Find a Tender", "cf": "Contracts Finder"}
LICENCE_TEXT = (
    "Contains public sector information licensed under the Open Government Licence v3.0 "
    "(Cabinet Office: Find a Tender and Contracts Finder)."
)

# NUTS 1 / ITL 1 regions used by Find a Tender, with the names Contracts Finder uses.
REGIONS = {
    "UKC": "North East", "UKD": "North West", "UKE": "Yorkshire and the Humber",
    "UKF": "East Midlands", "UKG": "West Midlands", "UKH": "East of England",
    "UKI": "London", "UKJ": "South East", "UKK": "South West", "UKL": "Wales",
    "UKM": "Scotland", "UKN": "Northern Ireland",
}
_NAME_TO_CODE = {v.lower(): k for k, v in REGIONS.items()}
_NAME_TO_CODE.update({"east": "UKH", "east of england": "UKH", "yorkshire and humber": "UKE", "yorkshire": "UKE"})
_TAG_STAGE = {"planning": "planning", "planningUpdate": "planning", "tender": "tender", "tenderUpdate": "tender",
              "tenderAmendment": "tender", "tenderCancellation": "tender", "award": "award", "awardUpdate": "award",
              "contract": "contract", "contractUpdate": "contract", "contractAmendment": "contract",
              "implementation": "contract", "contractTermination": "contract"}
_WS = re.compile(r"\s+")


def parse_dt(value: str | None) -> datetime | None:
    if not value:
        return None
    v = value.strip().replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(v)
    except ValueError:
        try:
            dt = datetime.strptime(v[:10], "%Y-%m-%d")
        except ValueError:
            return None
    if dt.tzinfo is None:
        # date-only deadlines mean the end of that day
        if len(v) == 10:
            dt = dt.replace(hour=23, minute=59, second=59)
        dt = dt.replace(tzinfo=timezone.utc)
    return dt


def _iso(dt: datetime | None) -> str | None:
    return dt.isoformat().replace("+00:00", "Z") if dt else None


def _amount(value: dict | None) -> tuple[float | None, str | None]:
    if not value:
        return None, None
    amt = value.get("amount", value.get("amountGross"))
    try:
        amt = float(amt) if amt is not None else None
    except (TypeError, ValueError):
        amt = None
    return amt, value.get("currency")


def region_code(value: str | None) -> str | None:
    if not value:
        return None
    v = value.strip().upper()
    if re.fullmatch(r"UK[C-N][0-9A-Z]*", v):
        return v
    if re.fullmatch(r"TL[C-N][0-9A-Z]*", v):
        # ITL codes (TLI3...) share their letters with NUTS (UKI3...); store one scheme
        return "UK" + v[2:]
    v = value.strip()
    return _NAME_TO_CODE.get(v.lower())


_ROLE_WORDS = (
    "tender", "procure", "purchas", "commercial", "contract", "bid", "sourcing", "supply", "supplier",
    "finance", "info", "enquir", "admin", "office", "team", "contact", "help", "service", "general", "category",
    "buying", "estates", "facilities", "corporate", "legal", "hr", "ict", "it", "digital", "frameworks",
)


def role_email(email: str | None) -> str | None:
    """Keep organisational mailboxes (tenders@, procurement@...). Drop ones that look personal (jane.smith@)."""
    if not email or "@" not in email:
        return None
    local = email.split("@", 1)[0].lower()
    tokens = [t for t in re.split(r"[^a-z]+", local) if t]
    for w in _ROLE_WORDS:
        if len(w) >= 5 and w in local:  # commercialcontracts@, eprocurement@
            return email.strip()
        if any(t == w or (len(w) >= 4 and t.startswith(w)) for t in tokens):  # it@, hr.team@, tenders@
            return email.strip()
    return None


def notice_url(source: str, release: dict) -> str | None:
    rid = release.get("id") or ""
    if source == "fts":
        return f"https://www.find-tender.service.gov.uk/Notice/{rid}" if rid else None
    m = re.match(r"([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})", rid)
    if m:
        return f"https://www.contractsfinder.service.gov.uk/Notice/{m.group(1)}"
    return None


def _stage(tags: list[str]) -> str:
    stages = [_TAG_STAGE.get(t) for t in tags or []]
    for s in ("contract", "award", "tender", "planning"):
        if s in stages:
            return s
    return (tags or ["unknown"])[0]


def flatten(release: dict, source: str) -> dict:
    """One clean, flat record per OCDS release."""
    tender = release.get("tender") or {}
    parties = release.get("parties") or []
    buyer_ref = release.get("buyer") or {}
    buyer = next((p for p in parties if "buyer" in (p.get("roles") or [])), None) or {}
    if not buyer and buyer_ref:
        buyer = next((p for p in parties if p.get("id") == buyer_ref.get("id")), {})
    addr = buyer.get("address") or {}
    contact = buyer.get("contactPoint") or {}

    codes: list[str] = []
    for item in tender.get("items") or []:
        for da in item.get("deliveryAddresses") or []:
            c = region_code(da.get("region"))
            if c and c not in codes:
                codes.append(c)
    buyer_region = region_code(addr.get("region"))
    region_from_buyer = False
    if not codes and buyer_region:
        codes.append(buyer_region)
        region_from_buyer = True

    cls = tender.get("classification") or {}
    cpv = [cls.get("id")] if cls.get("scheme", "CPV") == "CPV" and cls.get("id") else []
    for item in tender.get("items") or []:
        for c in [item.get("classification") or {}] + list(item.get("additionalClassifications") or []):
            if c.get("id") and c.get("scheme", "CPV") == "CPV" and c["id"] not in cpv:
                cpv.append(c["id"])

    value, currency = _amount(tender.get("value"))
    if value is None:
        lot_values = [_amount(l.get("value"))[0] for l in tender.get("lots") or []]
        lot_values = [v for v in lot_values if v is not None]
        if lot_values:
            value, currency = sum(lot_values), "GBP"

    awards = release.get("awards") or []
    suppliers = []
    award_value = None
    award_date = None
    for a in awards:
        for s in a.get("suppliers") or []:
            if s.get("name") and s["name"] not in suppliers:
                suppliers.append(s["name"])
        av, _ = _amount(a.get("value"))
        if av is not None:
            award_value = (award_value or 0) + av
        award_date = award_date or a.get("date")
    if award_value is None:
        for c in release.get("contracts") or []:
            cv, _ = _amount(c.get("value"))
            if cv is not None:
                award_value = (award_value or 0) + cv

    period = tender.get("contractPeriod") or {}
    if not period:
        lots = tender.get("lots") or []
        if lots:
            period = lots[0].get("contractPeriod") or {}
    suit = tender.get("suitability") or {}
    deadline = parse_dt((tender.get("tenderPeriod") or {}).get("endDate"))
    category = tender.get("mainProcurementCategory") or next(
        (a.get("mainProcurementCategory") for a in awards if a.get("mainProcurementCategory")), None)

    return {
        "source": SOURCES[source],
        "noticeId": release.get("id"),
        "ocid": release.get("ocid"),
        "url": notice_url(source, release),
        "title": _WS.sub(" ", tender.get("title") or "").strip() or None,
        "description": (tender.get("description") or "").strip() or None,
        "stage": _stage(release.get("tag") or []),
        "noticeTags": release.get("tag") or [],
        "status": tender.get("status"),
        "publishedAt": _iso(parse_dt(release.get("date"))),
        "deadline": _iso(deadline),
        "buyerName": buyer.get("name") or buyer_ref.get("name"),
        "buyerEmail": role_email(contact.get("email")),
        "buyerWebsite": contact.get("url") or (buyer.get("details") or {}).get("url"),
        "buyerTown": addr.get("locality"),
        "buyerPostcode": addr.get("postalCode"),
        "regions": codes,
        "regionFromBuyer": region_from_buyer,
        "regionNames": sorted({REGIONS[c[:3]] for c in codes if c[:3] in REGIONS}),
        "cpvCodes": cpv,
        "cpvDescription": cls.get("description"),
        "category": category,
        "procurementMethod": tender.get("procurementMethod") or tender.get("procurementMethodDetails"),
        "valueAmount": value,
        "valueCurrency": currency if value is not None else None,
        "contractStart": period.get("startDate"),
        "contractEnd": period.get("endDate"),
        "contractDurationDays": period.get("durationInDays"),
        "lotsCount": len(tender.get("lots") or []) or None,
        "suitableForSme": suit.get("sme"),
        "suitableForVcse": suit.get("vcse"),
        "suppliers": suppliers,
        "awardValue": award_value,
        "awardDate": award_date,
    }


def _norm(s: str | None) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (s or "").lower()).strip()


def _keyword_re(words: list[str]) -> re.Pattern | None:
    words = [w.strip() for w in words or [] if w and w.strip()]
    if not words:
        return None
    return re.compile(r"\b(?:" + "|".join(re.escape(w) for w in words) + r")", re.IGNORECASE)


def make_filter(*, keywords=None, exclude_keywords=None, cpv_prefixes=None, regions=None,
                min_value=None, max_value=None, only_open=False, sme_only=False,
                buyer_contains=None, include_nationwide=True, now: datetime | None = None):
    inc = _keyword_re(keywords)
    exc = _keyword_re(exclude_keywords)
    cpv_prefixes = [re.sub(r"\D", "", c) for c in cpv_prefixes or [] if re.sub(r"\D", "", c)]
    wanted_regions = [region_code(r) for r in regions or []]
    wanted_regions = [r for r in wanted_regions if r]
    buyer_n = _norm(buyer_contains) if buyer_contains else ""
    now = now or datetime.now(timezone.utc)

    def ok(rec: dict) -> bool:
        text = f"{rec.get('title') or ''} {rec.get('description') or ''}"
        if inc and not inc.search(text):
            return False
        if exc and exc.search(text):
            return False
        if cpv_prefixes and not any(c.startswith(p) for c in rec["cpvCodes"] for p in cpv_prefixes):
            return False
        if wanted_regions:
            have = rec["regions"]
            if not have:
                # UK-wide notices, or notices with no region given
                if not include_nationwide:
                    return False
            elif not any(h.startswith(w) or (w.startswith(h) and len(h) > 2) for h in have for w in wanted_regions):
                return False
        v = rec.get("valueAmount")
        if min_value is not None and (v is None or v < min_value):
            return False
        if max_value is not None and (v is None or v > max_value):
            return False
        if only_open:
            dl = parse_dt(rec.get("deadline"))
            if rec["stage"] != "tender" or rec.get("status") not in (None, "active", "planned") or not dl or dl < now:
                return False
        if sme_only and rec.get("suitableForSme") is False:
            return False
        if buyer_n and buyer_n not in _norm(rec.get("buyerName")):
            return False
        return True

    return ok


def dedupe(records: list[dict]) -> list[dict]:
    """Keep the newest release per procurement (ocid), then drop cross-posts of the same notice."""
    newest: dict[str, dict] = {}
    for r in records:
        key = r.get("ocid") or r.get("noticeId")
        cur = newest.get(key)
        if cur is None or (r.get("publishedAt") or "") > (cur.get("publishedAt") or ""):
            newest[key] = r
    seen: dict[tuple, dict] = {}
    for r in sorted(newest.values(), key=lambda r: r["source"] != SOURCES["fts"]):
        k = (_norm(r.get("buyerName")), _norm(r.get("title")), r["stage"])
        if not k[1]:
            k = (r.get("ocid"),)
        if k in seen:
            other = seen[k]
            other.setdefault("alsoPublishedOn", [])
            if r.get("url") and r["url"] not in other["alsoPublishedOn"]:
                other["alsoPublishedOn"].append(r["url"])
            continue
        seen[k] = r
    out = list(seen.values())
    out.sort(key=lambda r: r.get("publishedAt") or "", reverse=True)
    return out
