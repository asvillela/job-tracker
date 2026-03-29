"""
End-to-end test for the scraper flow.
Run from the project root: python3 backend/test_flow.py
"""
import sys
import os
import json
import urllib.parse

sys.path.insert(0, os.path.dirname(__file__))

from database import SessionLocal, engine
import models
import scraper as scraper_mod

models.Base.metadata.create_all(bind=engine)


def main():
    db = SessionLocal()
    company = None
    try:
        # 1. Insert test company
        print("→ Inserting test company...")
        company = models.Company(
            name="Amazon Test",
            linkedin_keywords="Finance Amazon Seattle",
            location_filter="Seattle",
            title_keywords="Principal Finance,Finance Manager,Senior Finance",
        )
        db.add(company)
        db.commit()
        db.refresh(company)
        print(f"  Created company id={company.id}")

        # 2. Show the URL that will be sent to Apify
        params = urllib.parse.urlencode(
            {"keywords": company.linkedin_keywords, "location": company.location_filter, "f_TPR": "r2592000"},
            quote_via=urllib.parse.quote_plus,
        )
        search_url = f"https://www.linkedin.com/jobs/search/?{params}"
        print(f"\n→ LinkedIn search URL:\n  {search_url}")

        # 3. Run scraper with raw-item debug enabled
        print("\n→ Running scraper (this may take a minute)...")
        new_count, raw_sample = _run_with_debug(company, db)

        # 4. Print raw sample so we can verify field names
        if raw_sample:
            print("\n── Raw first item from Apify (field names) ──")
            sample_display = {
                k: (v[:300] + "…" if k == "descriptionHtml" and isinstance(v, str) and len(v) > 300 else v)
                for k, v in raw_sample.items()
            }
            print(json.dumps(sample_display, indent=2, default=str))
            print("─────────────────────────────────────────────")

        # 5. Results
        print(f"\n✓ New jobs found: {new_count}")

        jobs = db.query(models.Job).filter(models.Job.company_id == company.id).all()

        print(f"\nFirst 5 job titles ({len(jobs)} total):")
        for job in jobs[:5]:
            print(f"  [{job.job_id}] {job.title} — {job.location}")

        all_new = all(j.newly_found for j in jobs)
        print(f"\nnewly_found=True for all inserted jobs: {all_new}")
        if not all_new:
            bad = [j.title for j in jobs if not j.newly_found]
            print(f"  Jobs missing newly_found: {bad}")

    finally:
        if company and company.id:
            print("\n→ Cleaning up...")
            db.query(models.Job).filter(models.Job.company_id == company.id).delete()
            db.query(models.Company).filter(models.Company.id == company.id).delete()
            db.commit()
            print("  Deleted test company and its jobs.")
        db.close()


def _run_with_debug(company, db):
    """Run scraper for one company and return (new_count, first_raw_item)."""
    import requests, time

    keywords = [k.strip() for k in (company.title_keywords or "").split(",") if k.strip()]

    params = urllib.parse.urlencode(
        {"keywords": company.linkedin_keywords or "", "location": company.location_filter or "", "f_TPR": "r2592000"},
        quote_via=urllib.parse.quote_plus,
    )
    search_url = f"https://www.linkedin.com/jobs/search/?{params}"

    payload = {"urls": [search_url], "count": 50}
    print(f"  POST payload: {json.dumps(payload)}")

    start_resp = requests.post(
        f"{scraper_mod.BASE}/acts/{scraper_mod.ACTOR_ID}/runs",
        params=scraper_mod._params(),
        headers=scraper_mod._headers(),
        json=payload,
        timeout=30,
    )
    print(f"  Apify start status: {start_resp.status_code}")
    if not start_resp.ok:
        print(f"  Apify error body: {start_resp.text[:500]}")
        start_resp.raise_for_status()

    run_data = start_resp.json()["data"]
    run_id = run_data["id"]
    dataset_id = run_data["defaultDatasetId"]
    print(f"  run_id={run_id}  dataset_id={dataset_id}")

    while True:
        time.sleep(scraper_mod.POLL_INTERVAL)
        status_resp = requests.get(
            f"{scraper_mod.BASE}/actor-runs/{run_id}",
            params=scraper_mod._params(),
            timeout=30,
        )
        status = status_resp.json()["data"]["status"]
        print(f"  status: {status}")
        if status == "SUCCEEDED":
            break
        if status in ("FAILED", "ABORTED", "TIMED-OUT"):
            raise RuntimeError(f"Apify run ended with status: {status}")

    items_resp = requests.get(
        f"{scraper_mod.BASE}/datasets/{dataset_id}/items",
        params=scraper_mod._params(),
        timeout=60,
    )
    items = items_resp.json()
    print(f"  Total items returned by Apify: {len(items)}")

    raw_sample = items[0] if items else None

    new_count = 0
    for item in items:
        title = item.get("title") or item.get("jobTitle") or ""
        if keywords and not any(kw.lower() in title.lower() for kw in keywords):
            continue
        job_id = str(item.get("jobId") or item.get("id") or "")
        if not job_id:
            continue
        if db.query(models.Job).filter(models.Job.job_id == job_id).first():
            continue
        db.add(models.Job(
            title=title,
            location=item.get("location") or "",
            job_id=job_id,
            url=item.get("jobUrl") or item.get("url") or "",
            date_posted=item.get("postedAt") or item.get("datePosted") or "",
            team=item.get("function") or None,
            company_id=company.id,
            newly_found=True,
        ))
        new_count += 1

    db.commit()
    return new_count, raw_sample


if __name__ == "__main__":
    main()
