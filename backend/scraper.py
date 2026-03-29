import os
import re
import time
import urllib.parse
import requests
from dotenv import load_dotenv
from sqlalchemy.orm import Session

import models

load_dotenv()

APIFY_TOKEN = os.getenv("APIFY_API_TOKEN")
ACTOR_ID = "curious_coder~linkedin-jobs-scraper"
BASE = "https://api.apify.com/v2"
POLL_INTERVAL = 5  # seconds between status checks


def _extract_job_id(text: str):
    """Extract company-internal job ID, e.g. 'Job ID: A3192563'."""
    if not text:
        return None
    m = re.search(r'Job\s+ID\s*:\s*([A-Za-z][A-Za-z0-9]+)', text)
    return m.group(1) if m else None


def _extract_base_pay(text: str):
    """Extract salary range, e.g. '82,700.00 - 117,100.00 USD annually'."""
    if not text:
        return None
    m = re.search(
        r'\$?[\d,]+(?:\.\d+)?\s*[-–]\s*\$?[\d,]+(?:\.\d+)?(?:\s+[A-Z]{2,3})?(?:\s+annually)?',
        text,
    )
    return m.group(0).strip() if m else None


def _extract_role_type(text: str):
    """Return 'individual_contributor', 'people_manager', or None."""
    if not text:
        return None
    t = text.lower()
    if "individual contributor" in t or "no direct reports" in t:
        return "individual_contributor"
    if any(p in t for p in ("people manager", "manages a team", "manage a team",
                             "lead a team of", "direct reports", "people leadership")):
        return "people_manager"
    return None


def _headers():
    return {"Content-Type": "application/json"}


def _params():
    return {"token": APIFY_TOKEN}


def run_scraper_for_company(company: models.Company, db: Session) -> int:
    """Scrape LinkedIn jobs for one company. Returns count of new jobs inserted."""

    # Each non-empty line in title_keywords is one AND-set.
    # A job matches if its title satisfies ANY set (OR between lines, AND within a line).
    # e.g. "Senior,Finance,Manager\nSr,Finance,Manager" → match either
    keyword_sets = [
        [w for w in line.lower().replace(',', ' ').split() if w]
        for line in (company.title_keywords or "").splitlines()
        if line.strip()
    ]

    def matches_keywords(title: str) -> bool:
        if not keyword_sets:
            return True
        t = title.lower()
        return any(all(w in t for w in kset) for kset in keyword_sets)

    # 1. Build LinkedIn search URL
    search_keywords = " ".join(filter(None, [company.name, company.linkedin_keywords]))
    params = urllib.parse.urlencode(
        {
            "keywords": search_keywords,
            "location": company.location_filter or "",
            "f_TPR": "r2592000",  # posted in the last 30 days
        },
        quote_via=urllib.parse.quote_plus,
    )
    search_url = f"https://www.linkedin.com/jobs/search/?{params}"
    print(f"[scraper] {company.name}: searching {search_url}")

    # 2. Start actor run
    payload = {
        "urls": [search_url],
        "count": company.max_results if company.max_results else 50,
    }
    start_resp = requests.post(
        f"{BASE}/acts/{ACTOR_ID}/runs",
        params=_params(),
        headers=_headers(),
        json=payload,
        timeout=30,
    )
    start_resp.raise_for_status()
    run_data = start_resp.json()["data"]
    run_id = run_data["id"]
    dataset_id = run_data["defaultDatasetId"]

    # 2. Poll until SUCCEEDED (or FAILED/ABORTED)
    while True:
        time.sleep(POLL_INTERVAL)
        status_resp = requests.get(
            f"{BASE}/actor-runs/{run_id}",
            params=_params(),
            timeout=30,
        )
        status_resp.raise_for_status()
        status = status_resp.json()["data"]["status"]
        if status == "SUCCEEDED":
            break
        if status in ("FAILED", "ABORTED", "TIMED-OUT"):
            raise RuntimeError(f"Apify run {run_id} ended with status: {status}")

    # 3. Fetch results
    items_resp = requests.get(
        f"{BASE}/datasets/{dataset_id}/items",
        params=_params(),
        timeout=60,
    )
    items_resp.raise_for_status()
    items = items_resp.json()

    # 4. Save company logo from first item whose company name matches ours.
    #    Always update so wrong logos get corrected on re-scan.
    def name_matches(item):
        candidate = (item.get("companyName") or item.get("company") or "").lower()
        return company.name.lower() in candidate or candidate in company.name.lower()
    logo = next(
        (item.get("companyLogo") for item in items
         if item.get("companyLogo") and name_matches(item)),
        None,
    )
    if logo and logo != company.logo_url:
        company.logo_url = logo
        db.commit()

    # 5. Filter by company name, title keywords and insert new jobs
    print(f"[scraper] {company.name}: {len(items)} items returned by Apify")
    new_count = 0
    for item in items:
        # Skip jobs not posted by the target company
        if not name_matches(item):
            poster = item.get("companyName") or item.get("company") or "?"
            print(f"[scraper]   skip (company mismatch): {poster!r}")
            continue

        title = item.get("title") or item.get("jobTitle") or ""

        if not matches_keywords(title):
            print(f"[scraper]   skip (title filter): {title!r}")
            continue

        job_id = str(item.get("id") or item.get("jobId") or "")
        if not job_id:
            print(f"[scraper]   skip (no job_id): {title!r}")
            continue

        exists = db.query(models.Job).filter(
            models.Job.job_id == job_id,
        ).first()
        if exists:
            print(f"[scraper]   skip (already exists): {title!r}")
            continue

        desc = item.get("descriptionText") or item.get("description") or ""
        job = models.Job(
            title=title,
            location=item.get("location") or "",
            job_id=job_id,
            url=item.get("link") or item.get("jobUrl") or item.get("url") or "",
            date_posted=item.get("postedAt") or item.get("datePosted") or "",
            team=item.get("jobFunction") or item.get("function") or None,
            company_id=company.id,
            newly_found=True,
            external_job_id=_extract_job_id(desc),
            base_pay=_extract_base_pay(desc),
            role_type=_extract_role_type(desc),
            description=desc or None,
        )
        db.add(job)
        new_count += 1
        print(f"[scraper]   + new: {title!r}")

    db.commit()
    print(f"[scraper] {company.name}: done — {new_count} new")
    return new_count


def fetch_job_from_url(url: str) -> dict:
    """Fetch a single LinkedIn job by direct URL via Apify. Returns extracted job dict."""
    m = re.search(r'(\d{10,})', url)
    url_job_id = m.group(1) if m else None

    run_resp = requests.post(
        f"{BASE}/acts/{ACTOR_ID}/runs",
        params=_params(),
        headers=_headers(),
        json={"urls": [url], "count": 1},
        timeout=30,
    )
    run_resp.raise_for_status()
    run_data = run_resp.json()["data"]
    run_id = run_data["id"]
    dataset_id = run_data["defaultDatasetId"]

    while True:
        time.sleep(POLL_INTERVAL)
        status_resp = requests.get(
            f"{BASE}/actor-runs/{run_id}", params=_params(), timeout=30
        )
        status_resp.raise_for_status()
        status = status_resp.json()["data"]["status"]
        if status == "SUCCEEDED":
            break
        if status in ("FAILED", "ABORTED", "TIMED-OUT"):
            raise RuntimeError(f"Apify run {run_id} ended with status: {status}")

    items_resp = requests.get(
        f"{BASE}/datasets/{dataset_id}/items", params=_params(), timeout=60
    )
    items_resp.raise_for_status()
    items = items_resp.json()

    if not items:
        raise ValueError("No job data returned for this URL")

    item = items[0]
    desc = item.get("descriptionText") or item.get("description") or ""
    job_id = str(item.get("id") or item.get("jobId") or url_job_id or "")

    return {
        "title": item.get("title") or item.get("jobTitle") or "",
        "location": item.get("location") or "",
        "job_id": job_id,
        "url": url,
        "date_posted": item.get("postedAt") or item.get("datePosted") or "",
        "team": item.get("jobFunction") or item.get("function") or None,
        "description": desc or None,
        "external_job_id": _extract_job_id(desc),
        "base_pay": _extract_base_pay(desc),
        "role_type": _extract_role_type(desc),
        "company_name": item.get("companyName") or item.get("company") or "",
    }


def run_all_scrapers(db: Session) -> int:
    """Run the scraper for every enabled company. Returns total new jobs inserted."""
    companies = db.query(models.Company).filter(
        (models.Company.enabled == True) | (models.Company.enabled == None)
    ).all()
    total = 0
    for company in companies:
        total += run_scraper_for_company(company, db)
    return total
