#!/usr/bin/env python3
"""Refresh the public source watch. Reviewed policy records change only by editorial decision."""
from __future__ import annotations

import argparse
import concurrent.futures
import datetime as dt
from email.utils import parsedate_to_datetime
import fcntl
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import sys
import tempfile
from urllib.parse import quote, urlencode, urljoin, urlsplit
from urllib.request import Request, urlopen
import xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "data/site.json"
ZONE = ZoneInfo("America/New_York")
LIMIT = 30
DATE = re.compile(r"/(20\d\d)/(\d\d)/(\d\d)/")
ISSUE_DATE = re.compile(r"([A-Za-z]+)-(\d{1,2})-(20\d\d)", re.I)
MAX_BYTES = 5_000_000


class Links(HTMLParser):
    """Only collect link text and hrefs. Nothing discovered becomes executable HTML."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links = []
        self.href = None
        self.aria = ""
        self.chunks = []

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            attributes = dict(attrs)
            self.href = attributes.get("href")
            self.aria = attributes.get("aria-label", "")
            self.chunks = []

    def handle_data(self, data):
        if self.href is not None:
            self.chunks.append(data)

    def handle_endtag(self, tag):
        if tag == "a" and self.href is not None:
            title = " ".join("".join(self.chunks).split())
            if title:
                self.links.append((self.href, title, self.aria))
            self.href = None


def https_url(value):
    return isinstance(value, str) and urlsplit(value).scheme == "https" and bool(urlsplit(value).hostname)


def isodate(value):
    if not isinstance(value, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        raise ValueError(f"Bad calendar date: {value}")
    return dt.date.fromisoformat(value)


def unique_ids(items, name):
    ids = [row["id"] for row in items]
    if not ids or len(ids) != len(set(ids)) or not all(re.fullmatch(r"[a-z0-9-]+", i) for i in ids):
        raise ValueError(f"{name} needs unique lowercase IDs")


def validate(site):
    if site.get("schemaVersion") != 1:
        raise ValueError("Unknown schemaVersion")
    edition = isodate(site["asOf"])
    topics = set(site["topics"])
    for key in ("records", "sources"):
        unique_ids(site[key], key)
    for row in site["records"]:
        for key in ("title", "status", "dateLabel", "change", "why", "area", "publisher"):
            if not isinstance(row.get(key), str) or not row[key].strip():
                raise ValueError(f"Empty {key} in {row['id']}")
        if row["topic"] not in topics or isodate(row["verifiedOn"]) > edition:
            raise ValueError(f"Bad topic or editorial date in {row['id']}")
        isodate(row["date"])
        if row.get("effectiveDate"):
            isodate(row["effectiveDate"])
        if not row["evidence"] or not all(e["label"] and https_url(e["url"]) for e in row["evidence"]):
            raise ValueError(f"Missing primary citation in {row['id']}")
        for event in row["milestones"]:
            isodate(event["date"])
            if not event["label"]:
                raise ValueError(f"Unlabeled milestone in {row['id']}")
    sources = {item["id"]: item for item in site["sources"]}
    for src in sources.values():
        if not https_url(src["url"]) or src["kind"] not in {"news", "register", "federal", "bill", "city", "county", "manual"} or src["topic"] not in topics:
            raise ValueError(f"Invalid source {src['id']}")
    for sid, results in site["discovery"].items():
        if sid not in sources or results["state"] not in ("ok", "unavailable"):
            raise ValueError(f"Unknown feed or check state: {sid}")
        isodate(results["lastAttempt"])
        if results.get("lastSuccess"):
            isodate(results["lastSuccess"])
        for item in results["items"]:
            isodate(item["date"])
            if not item["title"] or not https_url(item["url"]):
                raise ValueError(f"Bad discovery item in {sid}")


def get_bytes(url, accept):
    req = Request(url, headers={"User-Agent": "CarolinaPolicyDesk/1.0 (public source index)", "Accept": accept})
    with urlopen(req, timeout=16) as response:
        data = response.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise ValueError("Source exceeds the adapter's size limit")
        return data.decode(response.headers.get_content_charset() or "utf-8", errors="replace")


def from_index(src, today):
    page = Links()
    page.feed(get_bytes(src["url"], "text/html"))
    base_host = urlsplit(src["url"]).hostname
    found = {}
    recognized = 0
    for ref, title, aria in page.links:
        link = urljoin(src["url"], ref)
        host = urlsplit(link).hostname
        path = urlsplit(link).path
        if not https_url(link):
            continue
        if src["kind"] == "register":
            if host != "files.nc.gov" or not path.startswith("/oah/") or not path.lower().endswith(".pdf"):
                continue
            match = ISSUE_DATE.search(title)
            if not match:
                continue
            day = dt.datetime.strptime("-".join(match.groups()), "%B-%d-%Y").date()
            issue = re.search(r"Volume-(\d+)-Issue-(\d+)", title, re.I)
            if issue:
                title = f"NC Register, volume {int(issue[1])}, issue {int(issue[2])}"
            link = quote(link, safe="/:?#[]@!$&'()*+,;=%~-_.")
        elif src["kind"] in {"city", "county"}:
            if host != base_host:
                continue
            if src["kind"] == "city":
                if not path.startswith("/meetings/") or "city council" not in title.lower() or urlsplit(link).fragment:
                    continue
                words = re.search(r"([A-Za-z]+\s+\d{1,2},\s+20\d\d)", title)
                if not words:
                    continue
                day = dt.datetime.strptime(words[1], "%B %d, %Y").date()
            else:
                if path.lower() != "/filestream.ashx" or not re.match(r"(agenda|minutes) \(pdf\) for ", aria, re.I):
                    continue
                words = re.search(r"(\d{1,2}\s+[A-Za-z]+\s+20\d\d)", aria)
                if not words:
                    continue
                day = dt.datetime.strptime(words[1], "%d %B %Y").date()
                title = aria.replace(" (PDF)", "")
        else:
            match = DATE.search(path)
            if host != base_host or not path.startswith("/news/press-releases/") or not match:
                continue
            day = dt.date(*map(int, match.groups()))
        recognized += 1
        end = today + dt.timedelta(days=90) if src["kind"] in {"city", "county"} else today
        if day > end or today - day > dt.timedelta(days=90):
            continue
        if src.get("terms") and not any(term.casefold() in title.casefold() for term in src["terms"]):
            continue
        if link not in found:
            found[link] = {"title": title, "date": day.isoformat(), "url": link}
    if not recognized:
        raise ValueError("No dated records recognized; inspect page structure")
    return sorted(found.values(), key=lambda x: (x["date"], x["url"]), reverse=True)[:LIMIT]


def federal(src, today):
    params = [
        ("conditions[agencies][]", "environmental-protection-agency"),
        ("conditions[term]", "PFAS"),
        ("conditions[publication_date][gte]", (today - dt.timedelta(days=60)).isoformat()),
        ("conditions[publication_date][lte]", today.isoformat()),
        ("order", "newest"), ("per_page", str(LIMIT)),
    ]
    params.extend(("fields[]", key) for key in ("title", "publication_date", "html_url"))
    payload = json.loads(get_bytes(src["url"] + "?" + urlencode(params), "application/json"))
    if not isinstance(payload.get("results"), list) or not isinstance(payload.get("count"), int):
        raise ValueError("Unexpected Federal Register response")
    rows = []
    for rec in payload["results"]:
        if not https_url(rec["html_url"]) or urlsplit(rec["html_url"]).hostname not in {"www.federalregister.gov", "federalregister.gov"}:
            raise ValueError("Unexpected Federal Register item URL")
        when = isodate(rec["publication_date"])
        if when <= today:
            rows.append({"title":rec["title"], "date":when.isoformat(), "url":rec["html_url"]})
    return rows


def update_source(src, today):
    if src["kind"] == "federal":
        return federal(src, today)
    if src["kind"] == "bill":
        try:
            feed = ET.fromstring(get_bytes(src["url"], "application/rss+xml, application/xml"))
        except ET.ParseError as exc:
            raise ValueError("Invalid NCGA RSS document") from exc
        if feed.find("channel") is None:
            raise ValueError("Unknown NCGA feed format")
        items = []
        for node in feed.findall("./channel/item"):
            day = parsedate_to_datetime(node.findtext("pubDate", "")).date()
            link = node.findtext("link", "").strip()
            if not https_url(link) or urlsplit(link).hostname not in {"www.ncleg.gov", "ncleg.gov"}:
                raise ValueError("Unexpected NCGA bill link")
            if day <= today:
                items.append({"title":node.findtext("title","").strip(), "date":day.isoformat(), "url":link})
        if not items:
            raise ValueError("No dated bill actions returned")
        # NCGA emits bill actions in procedural order, including actions on the same date.
        return sorted(reversed(items), key=lambda row:row["date"], reverse=True)[:LIMIT]
    return from_index(src, today)


def save_site(site):
    validate(site)
    content = json.dumps(site, ensure_ascii=False, indent=2) + "\n"
    if content == SITE.read_text():
        return
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=SITE.parent, delete=False) as handle:
        temporary = Path(handle.name)
        try:
            handle.write(content)
            handle.flush()
            os.fsync(handle.fileno())
        except BaseException:
            temporary.unlink(missing_ok=True)
            raise
    try:
        temporary.chmod(SITE.stat().st_mode & 0o777)
        os.replace(temporary, SITE)
    finally:
        temporary.unlink(missing_ok=True)


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--check", action="store_true", help="validate curated and discovery data without network or writes")
    cli.add_argument("--source", action="append", metavar="ID", help="refresh a specific automated source (repeatable)")
    cli.add_argument("--strict", action="store_true", help="return 2 if any source could not be checked; retain prior links")
    args = cli.parse_args()
    # Linux/macOS directory lock has no lock file to leak into the static export.
    fd = os.open(str(SITE.parent), os.O_RDONLY)
    try:
        fcntl.flock(fd, fcntl.LOCK_SH if args.check else fcntl.LOCK_EX)
        site = json.loads(SITE.read_text(encoding="utf-8"))
        validate(site)
        if args.check:
            print(f"Validated {len(site['records'])} reviewed records, {len(site['sources'])} source desks.")
            return 0
        sources = {s["id"]:s for s in site["sources"] if s["kind"] != "manual"}
        if args.source:
            invalid = set(args.source) - set(sources)
            if invalid:
                cli.error(f"Unavailable or manual source: {', '.join(sorted(invalid))}")
            sources = {i:sources[i] for i in dict.fromkeys(args.source)}
        today = dt.datetime.now(ZONE).date()
        fails = 0
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            tasks = {k:pool.submit(update_source, src, today) for k, src in sources.items()}
            for key, job in tasks.items():
                old = site["discovery"].get(key, {})
                try:
                    items = job.result()
                    site["discovery"][key] = {"state":"ok","lastAttempt":today.isoformat(),"lastSuccess":today.isoformat(),"items":items}
                    print(f"{key}: {len(items)} source leads")
                except (OSError, TimeoutError, ValueError, KeyError) as err:
                    fails += 1
                    site["discovery"][key] = {"state":"unavailable","lastAttempt":today.isoformat(),"lastSuccess":old.get("lastSuccess"),"items":old.get("items", [])}
                    print(f"{key}: unavailable; retained previous data ({err})", file=sys.stderr)
        save_site(site)
        return 2 if fails and args.strict else 0
    finally:
        os.close(fd)


if __name__ == "__main__":
    sys.exit(main())
