/* The public edition is a static snapshot. Browsing, filtering and calendar sorting are local. */
window.renderSite = async function renderSite(data, root) {
  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([name, value]) => {
      if (value === null || value === undefined) return;
      if (name === "class") node.className = value;
      else node.setAttribute(name, String(value));
    });
    children.flat().forEach(child => {
      if (child !== undefined && child !== null) {
        node.append(child instanceof Node ? child : document.createTextNode(String(child)));
      }
    });
    return node;
  }
  function sourceLink(ref) {
    return el("a", {href: ref.url, class:"pd-source-link"}, ref.label);
  }
  function dateText(iso, short = false) {
    const format = short ? {month:"short", day:"numeric"} : {month:"short", day:"numeric", year:"numeric"};
    return new Intl.DateTimeFormat("en-US", {...format,timeZone:"UTC"}).format(new Date(iso+"T12:00:00Z"));
  }
  function todayInCarolina() {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone:"America/New_York", year:"numeric", month:"2-digit", day:"2-digit"
    }).formatToParts(new Date());
    const pick = type => parts.find(p => p.type === type).value;
    return [pick("year"),pick("month"),pick("day")].join("-");
  }
  const today = todayInCarolina();
  const edition = data.asOf;
  const records = data.records;
  const hearings = records.flatMap(record =>
    record.milestones.map(m => ({...m,record}))).sort((a,b) => a.date.localeCompare(b.date)
      || a.record.title.localeCompare(b.record.title));
  const upcoming = hearings.filter(m => m.date >= today);
  const dayLabel = iso => el("time", {datetime:iso}, dateText(iso));
  const resultPanel = el("div", {class:"pd-log"});
  const resultsCount = el("p", {class:"pd-count",role:"status","aria-live":"polite"});
  const more = el("button", {type:"button",class:"pd-more"},"Show more updates");
  const query = new URLSearchParams(location.search);
  const ids = new Set(records.map(r=>r.id));
  const originalAnchor = location.hash.slice(1);
  let limit = 8;

  function recordAction(date, label) {
    return el("span", {class:"pd-action"}, el("span",{},label+" "), dayLabel(date));
  }
  function recordCard(r) {
    const badge = el("span", {class:"pd-status"}, r.status);
    const detail = el("details", {id:"record-"+r.id,class:"pd-record"});
    const tags = el("span", {class:"pd-tags"},el("span",{},data.topics[r.topic]),el("span",{},r.area));
    const summary = el("summary", {},el("span", {class:"pd-summary-text"},
      tags,el("strong", {class:"pd-record-title"},r.title),recordAction(r.date,r.dateLabel)),
      el("span", {class:"pd-summary-side"}, badge,el("span",{class:"pd-chevron","aria-hidden":"true"},"⌄")));
    const facts = el("div", {class:"pd-detail"},
      el("p",{class:"pd-change"},r.change),
      el("p",{class:"pd-relevance"},el("b",{},"Why it matters")," "+r.why));
    if (r.effectiveDate) facts.append(el("p", {class:"pd-note"},recordAction(r.effectiveDate,"Took legal effect")));
    if (r.readingNote) facts.append(el("p",{class:"pd-note"},r.readingNote));
    if (r.milestones.length) {
      const lines = el("ul",{class:"pd-record-events"});
      r.milestones.forEach(m => lines.append(el("li",{},dayLabel(m.date),m.time ? " · "+m.time+" · " : " · ",m.label)));
      facts.append(lines);
    }
    facts.append(el("div",{class:"pd-citations"},
      el("span",{class:"pd-attribution"},r.publisher+" · Reviewed "+dateText(r.verifiedOn)),
      ...r.evidence.map(sourceLink)));
    detail.append(summary,facts);
    return detail;
  }
  const search = el("input",{type:"search",id:"pd-query",placeholder:"PFAS, driveway, revaluation…",autocomplete:"off"});
  search.value = query.get("q") || "";
  function selectField(id, label, defaultLabel, choices) {
    const select = el("select",{id:"pd-"+id});
    select.append(el("option",{value:""},defaultLabel));
    choices.forEach(([value,text])=>select.append(el("option",{value},text)));
    if ([...select.options].some(o => o.value===query.get(id))) select.value=query.get(id);
    return {select, label:el("label",{for:select.id},el("span",{},label),select)};
  }
  const uniqueOptions = key => [...new Set(records.map(r=>r[key]))].sort().map(v=>[v,v]);
  const topic = selectField("topic","Topic","All topics",Object.entries(data.topics));
  const area = selectField("area","Place","All places",uniqueOptions("area"));
  const status = selectField("status","Decision stage","All stages",uniqueOptions("status"));
  const reset = el("button",{type:"button",class:"pd-clear"},"Clear filters");
  const control = el("div",{class:"pd-filters controls"},
    el("label",{for:search.id},el("span",{},"Search updates"),search),
    topic.label,area.label,status.label,reset);
  function clearControls() {
    search.value=""; topic.select.value=""; area.select.value=""; status.select.value="";
    limit=8;
  }
  function setQuery() {
    const url = new URL(location.href);
    Object.entries({q:search.value.trim(),topic:topic.select.value,area:area.select.value,status:status.select.value})
      .forEach(([k,v])=> v ? url.searchParams.set(k,v) : url.searchParams.delete(k));
    if (url.hash.startsWith("#record-")) url.hash = "updates";
    history.replaceState(null,"",url.pathname+url.search+url.hash);
  }
  function renderResults() {
    const keywords = search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    const hits = records.filter(r=>{
      const hay = [r.title,r.change,r.why,r.id,r.publisher,r.area,r.readingNote||"",data.topics[r.topic],r.status,
        r.evidence.map(x=>x.label).join(" ")].join(" ").toLocaleLowerCase();
      return (!topic.select.value||r.topic===topic.select.value)
        && (!area.select.value||r.area===area.select.value) && (!status.select.value||r.status===status.select.value)
        && keywords.every(word=>hay.includes(word));
    });
    // Future scheduled windows follow the dated record of decisions; the calendar handles upcoming events.
    hits.sort((a,b)=>Number(a.date>today)-Number(b.date>today)
      || (a.date>today ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date))
      || a.title.localeCompare(b.title));
    resultsCount.textContent = hits.length ? "Showing "+Math.min(limit,hits.length)+" of "+hits.length+" updates" : "0 matching updates";
    resultPanel.replaceChildren(...hits.slice(0,limit).map(recordCard));
    if (!hits.length) resultPanel.append(el("p",{class:"pd-empty"},"No updates match these filters. Try another term or clear the filters."));
    more.hidden = hits.length <= limit;
    reset.disabled = !search.value && !topic.select.value && !area.select.value && !status.select.value;
  }
  function apply() { limit=8; setQuery(); renderResults(); }
  search.addEventListener("input",apply);
  [topic.select, area.select, status.select].forEach(s =>s.addEventListener("change",apply));
  reset.addEventListener("click",()=>{clearControls();setQuery();renderResults();search.focus()});
  more.addEventListener("click",()=>{
    const prev = limit;
    limit+=8; renderResults();
    const next = resultPanel.children[prev]?.querySelector("summary");
    if (next) next.focus({preventScroll:true});
  });

  function goRecord(id, updateHash=true) {
    if (!ids.has(id)) return;
    clearControls(); limit=Infinity;
    if (updateHash) {
      const url = new URL(location.href);
      ["q","topic","area","status"].forEach(key=>url.searchParams.delete(key));
      url.hash="record-"+id;
      history.pushState(null,"",url.pathname+url.search+url.hash);
    }
    renderResults();
    const detail=document.getElementById("record-"+id);
    detail.open=true;
    const summary=detail.querySelector("summary");
    summary.focus({preventScroll:true});
    detail.scrollIntoView({block:"start"});
  }
  function recordLink(r, label) {
    const a=el("a",{href:"#record-"+r.id},label);
    a.addEventListener("click",event=>{
      if (event.ctrlKey||event.metaKey||event.shiftKey||event.altKey) return;
      event.preventDefault(); goRecord(r.id);
    });
    return a;
  }

  const newsSection = el("section",{class:"pd-section",id:"updates","aria-labelledby":"pd-updates"},
    el("div",{class:"pd-heading"},el("h2",{id:"pd-updates"},"Policy updates"),resultsCount),
    control,resultPanel,more);
  const calendar = el("section",{class:"pd-section",id:"calendar","aria-labelledby":"pd-calendar"},
    el("div",{class:"pd-heading"},el("h2",{id:"pd-calendar"},"Dates to watch"),
      el("span",{class:"pd-attribution"},"North Carolina local time")));
  const calendarList = el("ol",{class:"pd-calendar"});
  if (upcoming.length) {
    upcoming.forEach(m=>{
      const mDate = el("time",{class:"pd-calendar-date",datetime:m.date},dateText(m.date));
      calendarList.append(el("li",{},mDate,el("span",{},el("b",{},m.label),
        m.time ? el("span",{class:"pd-clock"}," · "+m.time) : null,
        el("span",{class:"pd-calendar-title"},recordLink(m.record,m.record.title)))));
    });
    calendar.append(calendarList);
  } else calendar.append(el("p",{class:"pd-empty"},"No future dates appear in the reviewed edition. The source desks below link to current calendars."));
  const lead = [...records].filter(r=>r.date<=edition && r.topic==="water")
    .sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id))[0];
  const next=upcoming[0];
  const leadPanel=el("section",{class:"pd-lead"},
    el("div",{class:"pd-brief"},
      el("span",{class:"pd-kicker"},"From the public record · "+dateText(edition)),
      el("h2",{},lead.title),el("p",{},lead.change),recordLink(lead,"Read the record")),
    el("aside",{class:"pd-next"},
      el("span",{class:"pd-kicker"},next?"Next date":"Latest edition"),
      el("strong",{class:"pd-next-date"},next?dateText(next.date,true):dateText(edition,true)),
      el("p",{},next?next.label:"Editorial review"),
      next ? recordLink(next.record,next.record.title) : null));
  const desks = el("section",{class:"pd-section",id:"sources","aria-labelledby":"pd-sources"},
    el("h2",{id:"pd-sources"},"Source desks"),
    el("p",{class:"pd-section-intro"},"Agency notices appear here before editorial review. Open a desk for its source, collection method and latest discoveries."));
  const deskGrid = el("div",{class:"pd-desks"});
  data.sources.forEach(src=>{
    const watch=data.discovery[src.id];
    const details=el("details",{class:"pd-desk"});
    let mode = "Manual review";
    if(src.kind!=="manual") mode = watch?.state==="ok"?"Automated index":watch?.state==="unavailable"?"Refresh unavailable":"Awaiting first refresh";
    const body=el("div",{class:"pd-desk-body"},el("p",{},src.how),sourceLink({label:"Open official source",url:src.url}));
    if(src.kind!=="manual") {
      const last=watch?.lastSuccess?"Last successful check "+dateText(watch.lastSuccess):"No successful check recorded";
      body.append(el("p",{class:"pd-attribution"},last+(watch?.state==="unavailable"?" · Last attempt "+dateText(watch.lastAttempt):"")));
      if(watch?.items.length) {
        body.append(el("p",{class:"pd-watch-label"},"Unreviewed source titles"));
        const l=el("ul",{class:"pd-leads"});
        watch.items.forEach(item=>l.append(el("li",{},dayLabel(item.date),sourceLink({label:item.title,url:item.url}))));
        body.append(l);
      } else body.append(el("p",{class:"pd-note"},"No discovery links are available in the saved window."));
    }
    details.append(el("summary",{},el("span",{},el("strong",{},src.name),el("small",{},mode)),
      el("span",{class:"pd-chevron","aria-hidden":"true"},"⌄")),body);
    deskGrid.append(details);
  });
  desks.append(deskGrid);
  const selfNav = el("nav",{"aria-label":"Policy desk sections",class:"pd-nav"},...[
    ["updates","Updates"],["calendar","Dates to watch"],["sources","Source desks"]
  ].map(([id,label])=>el("a",{href:"#"+id},label)));
  const shell = el("div",{class:"policy-desk"},selfNav,leadPanel,newsSection,calendar,desks);
  root.replaceChildren(shell);
  renderResults();
  if (originalAnchor.startsWith("record-")) goRecord(originalAnchor.slice(7),false);
  window.addEventListener("hashchange",()=>{
    if (location.hash.startsWith("#record-")) goRecord(location.hash.slice(8),false);
  });
};
