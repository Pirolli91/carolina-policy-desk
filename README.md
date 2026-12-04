# Carolina Policy Desk

Follow decisions from Raleigh to Mebane and see when each change affects water, schools, property, or small business.

**Package 6 · Public edition.**

[One-page research brief (PDF)](RESEARCH.pdf) · [Editable research brief](RESEARCH.md) · [Complete file tree](TREE.txt) · [Platform limits](PLATFORM.md)

## Preview the supplied build

From the extracted repository folder, run the following command. The included out directory is a working snapshot.

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory out
```

Open http://127.0.0.1:8000. Stop the preview with Ctrl+C. To compare two sites at once, use a different port for the second site. Each origin has its own browser storage.

## Run locally

Use Node 22 or later and Python 3. The pinned lockfile and local fonts allow the production build to use committed data once npm dependencies have been installed.

```sh
npm ci
npm run build
npm run preview
```

Open http://127.0.0.1:8000 in a browser. Each package runs at the root of its own origin. The preview server binds to the local computer. The public directory is regenerated at build time. Edit the source site.js, optional site.css, assets, and data directories.

## Cloudflare Pages

Connect this repository to Pages with production branch main, root directory set to the repository root, build command `npm run build`, output directory `out`, Node version 22 or later, and no server adapter. The preset can be None or Next.js Static HTML Export. Use the provider's normal dependency installation or `npm ci`. The generated pages are plain static files with directory-style URLs. Push reviewed data and code to trigger a new build. The dated [hosting limits and cost assumptions](PLATFORM.md) include Vercel settings and terms.

**Public sources.** Files under data are published as static assets. Keep credentials, personal application notes and private exports outside this repository. Local data changes become the public snapshot after Muse reviews, commits and pushes them.

## Handoff to Muse

The public desk covers North Carolina water and PFAS policy, charter schools, property and HOAs, contracting, taxes, and development in Mebane and Alamance County. The home page offers shareable filters, individual record links and a calendar of upcoming dates. Each entry includes the source, a date label, the decision stage and a practical reason to follow it. Keep private application details, addresses and vendor account information in their respective private dashboards.

### Refresh and publication

Run these commands from the repo root on Muse’s Linux host with Python 3.9 or later and a system timezone database. No accounts or API keys are required to refresh this package.

```bash
python3 scripts/refresh.py --check
python3 scripts/refresh.py --strict
```

Daily on business days, run the refresh. It reads ten public sources and updates only `discovery` in `data/site.json`. Inspect the diff. To isolate a correction or endpoint outage, use `python3 scripts/refresh.py --source mebane --source bill-s1043 --strict`. The full and partial commands retain each failed source’s last successful results and stamp its failed check. Strict mode returns exit code 2 for a source failure. A successful check with zero matching titles is recorded as a successful empty window. A second run on the same NC calendar day with the same input produces the same file. Writers serialize on the data directory and replace the JSON atomically.

Each week, read new source links and check the eight manual desks. For material deadlines, revisit the issuing body before the date and check its disposition afterward. Transcribe a concise original summary into a reviewed record, add a specific source location, and advance `verifiedOn`. Advance the edition’s `asOf` to the completed editorial review date. Re-run `--check`, build using the settings above, and commit reviewed changes under `data/`. Automated source checks leave both editorial dates intact. Configure the cadence locally. The public site makes no third-party API requests.

### Data dictionary

| Path | Meaning |
|---|---|
| `data/site.json → schemaVersion, asOf, timezone` | Integer schema version, ISO edition review date, and `America/New_York`. |
| `topics` | Stable keys `water, schools, property, business, tax, local` mapped to visible labels. |
| `records[] → id, topic, area, status, title` | Stable lowercase permalink ID, beat key, geography, exact decision stage and headline. Preserve IDs when updating the same event. |
| `date, dateLabel, effectiveDate?` | ISO date of the action or announced future event, the date’s meaning, and a separately verified legal effective date when one exists. |
| `change, why, readingNote?, publisher, verifiedOn` | What happened, significance, a material qualification, issuing authority and the date an editor checked the evidence. |
| `evidence[] → label, url` | One or more HTTPS references. Include document section, printed page, court file or bill edition in the link label where appropriate. |
| `milestones[] → date, label, time?` | Dated hearing, deadline, scheduled event or application opening. A passing date moves out of the upcoming calendar automatically. The editor owns the decision stage. |
| `sources[] → id, name, topic, url, kind, how, terms?` | Source identity, scope and collection instructions. `kind` selects `bill, city, county, federal, news, register, manual`. News uses case-insensitive title terms. |
| `discovery[sourceId]` | `state` is `ok` or `unavailable`. `lastAttempt` and nullable `lastSuccess` are ISO dates. `items[]` holds title, source date and URL. City/county entries use the scheduled meeting date, bill entries the date of recorded action. |

To share a filtered view, copy its URL after choosing filters. A direct address such as `/#record-private-well-inspectors` opens that record. Source registries, legislative statuses and legal digests change independently. Preserve older dated actions and link a later record when a proposal advances.

### Collection rules and interpretation

- **Legislation.** Read the official RSS for the two watched bills and review newly filed bills or chaptered acts weekly. The biennial session identifier `2025` covers the 2025–26 session. A future session calls for a new feed and stable record ID. A bill or committee referral supplies the proposal’s history. Confirm an enactment against the final session law, its exceptions and section-specific effective dates.
- **State and federal rules.** Check the Register index twice monthly and scan the original notice for dates and submitting agency. Verify the Administrative Code or the final federal notice before describing a rule as effective. The federal adapter uses the EPA agency slug, “PFAS”, a 60-day window, newest order and up to 30 records. The federal full-text search can surface national documents that have little NC relevance.
- **Agency notices.** The four agency indexes use the first results page, official dated article paths and a 90-day lookback. Their topic terms select candidate headlines. The Register adapter recognizes dated issue PDFs. These are discovery surfaces, so source indexing, headline wording and the first-page limit all affect coverage.
- **Local decisions.** The city adapter uses dated Mebane City Council links. The county adapter reads dated agenda/approved-minutes PDF labels on its official eSCRIBE landing page. They scan what the current index exposes, within 90 days either side of today. Check original agendas, staff packets, adopted ordinances and approved minutes. For Mebane’s 2026 table of recaps, several displayed month labels point to the September PDF. Read the meeting date inside the document. Published dollar amounts in an agenda remain proposals until a later vote is verified.
- **Tax and property.** The published FY 2026–27 tax schedule reports dollars per $100 of assessed value. A parcel’s taxing jurisdiction and district determine the applicable combination. DOR’s rate-schedule page reviewed for this edition still refers to the older trigger regime. S.L. 2026-41 §44.1 governs the 2027–29 figure on the site. For HOA items, consult the applicable session law, recorded declaration, relevant court disposition and the question before that court.
- **Schools.** State funding legislation and school admissions are distinct records. ACS and Hawbridge set separate windows. The Hawbridge source verified the November opening. Its final lottery cutoff still requires school confirmation.
- **Scope and rights.** Keep source titles, dates, citations and original summaries. Avoid republishing attachment bundles, maps, drawings and third-party images from local packets. A posted agenda or staff recommendation establishes what was scheduled. Publish the outcome only when the issuing body supplies a decision record.

### Source directory

| Desk | Collection | Authoritative URL |
|---|---|---|
| North Carolina Register | Issue PDF table | [https://www.oah.nc.gov/documents/north-carolina-register](https://www.oah.nc.gov/documents/north-carolina-register) |
| NC DEQ press releases | Dated article links | [https://www.deq.nc.gov/news/press-releases](https://www.deq.nc.gov/news/press-releases) |
| Federal Register • EPA | Document API | [https://www.federalregister.gov/api/v1/documents.json](https://www.federalregister.gov/api/v1/documents.json) |
| NC Department of Public Instruction | Dated article links | [https://www.dpi.nc.gov/news/press-releases](https://www.dpi.nc.gov/news/press-releases) |
| NC Department of Administration | Dated article links | [https://www.doa.nc.gov/news/press-releases](https://www.doa.nc.gov/news/press-releases) |
| NC Department of Revenue | Dated article links | [https://www.ncdor.gov/news/press-releases](https://www.ncdor.gov/news/press-releases) |
| NCGA bill lookup | Editorial review | [https://www.ncleg.gov/BillLookup](https://www.ncleg.gov/BillLookup) |
| NC Administrative Code | Editorial review | [https://www.oah.nc.gov/rules-division/participating-rulemaking-process/about-north-carolina-administrative-code](https://www.oah.nc.gov/rules-division/participating-rulemaking-process/about-north-carolina-administrative-code) |
| NCGA Chapter 47F | Editorial review | [https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/ByChapter/Chapter_47F.html](https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/ByChapter/Chapter_47F.html) |
| NC appellate opinions | Editorial review | [https://www.nccourts.gov/documents/appellate-court-opinions](https://www.nccourts.gov/documents/appellate-court-opinions) |
| Mebane City Council | Dated council links | [https://cityofmebanenc.gov/council-meetings/](https://cityofmebanenc.gov/council-meetings/) |
| Alamance County commissioners | Dated eSCRIBE PDF links | [https://pub-alamance-nc.escribemeetings.com/](https://pub-alamance-nc.escribemeetings.com/) |
| Alamance County Tax Department | Editorial review | [https://www.alamancecountync.gov/property_records/tax/2027_revaluation___appeals.php](https://www.alamancecountync.gov/property_records/tax/2027_revaluation___appeals.php) |
| Alamance Community School admissions | Editorial review | [https://www.alamancecommunityschool.net/admissions](https://www.alamancecommunityschool.net/admissions) |
| Hawbridge admissions | Editorial review | [https://thehawbridgeschool.org/Admissions/](https://thehawbridgeschool.org/Admissions/) |
| NC electronic Vendor Portal | Editorial review | [https://evp.nc.gov/](https://evp.nc.gov/) |
| NCGA • HB 1212 | Per-bill RSS | [https://webservices.ncleg.gov/BillHistory/2025/H1212/RSS](https://webservices.ncleg.gov/BillHistory/2025/H1212/RSS) |
| NCGA • SB 1043 | Per-bill RSS | [https://webservices.ncleg.gov/BillHistory/2025/S1043/RSS](https://webservices.ncleg.gov/BillHistory/2025/S1043/RSS) |

## Source and generated files

The static page shell lives under pages and components. site.js implements this edition’s controls. The build assembles the content of assets and data into public, and exports all routes to out. TREE.txt lists every supplied file, including the compiled preview. Git ignores generated output and local dependencies. Source edits belong outside out and public.
