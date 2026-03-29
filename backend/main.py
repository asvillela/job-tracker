from contextlib import asynccontextmanager
from fastapi import FastAPI, UploadFile, File, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy.orm import Session
from typing import Optional
import pdfplumber
import io
import uuid
from sqlalchemy import text, func
from database import engine, get_db, DATABASE_URL
import models
from scraper import run_all_scrapers, fetch_job_from_url, _extract_job_id, _extract_base_pay, _extract_role_type


@asynccontextmanager
async def lifespan(app: FastAPI):
    print(f"[db] {DATABASE_URL}")
    models.Base.metadata.create_all(bind=engine)
    with engine.connect() as conn:
        # Column additions
        for stmt in [
            "ALTER TABLE profiles ADD COLUMN cv_filename VARCHAR",
            "ALTER TABLE companies ADD COLUMN logo_url VARCHAR",
            "ALTER TABLE companies ADD COLUMN enabled BOOLEAN DEFAULT 1",
            "ALTER TABLE companies ADD COLUMN max_results INTEGER DEFAULT 50",
            "ALTER TABLE jobs ADD COLUMN external_job_id VARCHAR",
            "ALTER TABLE jobs ADD COLUMN base_pay VARCHAR",
            "ALTER TABLE jobs ADD COLUMN role_type VARCHAR",
            "ALTER TABLE jobs ADD COLUMN date_applied VARCHAR",
            "ALTER TABLE jobs DROP COLUMN ai_verdict",
            "ALTER TABLE jobs DROP COLUMN ai_reason",
            "ALTER TABLE jobs ADD COLUMN description TEXT",
        ]:
            try:
                conn.execute(text(stmt))
                conn.commit()
            except Exception:
                pass  # column already exists

        # Migrate jobs: change unique constraint from (job_id) → (job_id, company_id)
        # so the same LinkedIn job can be tracked independently per company entry.
        row = conn.execute(text(
            "SELECT sql FROM sqlite_master WHERE type='table' AND name='jobs'"
        )).fetchone()
        sql = (row[0] or "") if row else ""
        already_migrated = "UNIQUE (job_id, company_id)" in sql
        if not already_migrated:
            print("[db] Migrating jobs table: unique(job_id) → unique(job_id, company_id)")
            conn.execute(text("PRAGMA foreign_keys=off"))
            conn.execute(text("""
                CREATE TABLE jobs_new (
                    id      INTEGER NOT NULL PRIMARY KEY,
                    title   VARCHAR,
                    location VARCHAR,
                    job_id  VARCHAR,
                    url     VARCHAR,
                    date_posted VARCHAR,
                    team    VARCHAR,
                    company_id INTEGER REFERENCES companies(id),
                    status  VARCHAR,
                    referral_status VARCHAR,
                    referral_contact VARCHAR,
                    newly_found BOOLEAN DEFAULT '1',
                    date_added DATETIME,
                    external_job_id VARCHAR,
                    base_pay VARCHAR,
                    role_type VARCHAR,
                    UNIQUE (job_id, company_id)
                )
            """))
            conn.execute(text("""
                INSERT INTO jobs_new
                SELECT id, title, location, job_id, url, date_posted, team, company_id,
                       status, referral_status, referral_contact, newly_found, date_added,
                       external_job_id, base_pay, role_type
                FROM jobs
            """))
            conn.execute(text("DROP TABLE jobs"))
            conn.execute(text("ALTER TABLE jobs_new RENAME TO jobs"))
            conn.execute(text("PRAGMA foreign_keys=on"))
            conn.commit()
            print("[db] Migration complete.")
    yield


app = FastAPI(lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_or_create_profile(db: Session) -> models.Profile:
    profile = db.query(models.Profile).first()
    if not profile:
        profile = models.Profile()
        db.add(profile)
        db.commit()
        db.refresh(profile)
    return profile


@app.get("/")
def health_check():
    return {"status": "ok"}


# --- Profile ---

@app.get("/api/profile")
def get_profile(db: Session = Depends(get_db)):
    profile = db.query(models.Profile).first()
    if not profile:
        return {"id": None, "cv_text": None, "experience_summary": None, "cv_filename": None}
    return {
        "id": profile.id,
        "cv_text": profile.cv_text,
        "experience_summary": profile.experience_summary,
        "cv_filename": profile.cv_filename,
    }


@app.post("/api/profile/upload")
async def upload_cv(file: UploadFile = File(...), db: Session = Depends(get_db)):
    if file.content_type != "application/pdf":
        raise HTTPException(status_code=400, detail="Only PDF files are accepted.")

    contents = await file.read()
    text_pages = []
    with pdfplumber.open(io.BytesIO(contents)) as pdf:
        for page in pdf.pages:
            page_text = page.extract_text()
            if page_text:
                text_pages.append(page_text)
    cv_text = "\n\n".join(text_pages)

    profile = get_or_create_profile(db)
    profile.cv_text = cv_text
    profile.cv_filename = file.filename
    db.commit()
    return {"status": "ok"}


class SummaryPayload(BaseModel):
    summary: str


@app.post("/api/profile/summary")
def save_summary(payload: SummaryPayload, db: Session = Depends(get_db)):
    profile = get_or_create_profile(db)
    profile.experience_summary = payload.summary
    db.commit()
    return {"status": "ok"}


# --- Companies ---

class CompanyPayload(BaseModel):
    name: str
    linkedin_keywords: str = ""
    location_filter: str = ""
    title_keywords: str = ""
    enabled: bool = True
    logo_url: Optional[str] = None
    max_results: int = 50


class CompanyEnabledPatch(BaseModel):
    enabled: bool


def company_to_dict(c: models.Company) -> dict:
    return {
        "id": c.id,
        "name": c.name,
        "linkedin_keywords": c.linkedin_keywords,
        "location_filter": c.location_filter,
        "title_keywords": c.title_keywords,
        "logo_url": c.logo_url,
        "enabled": c.enabled if c.enabled is not None else True,
        "max_results": c.max_results if c.max_results is not None else 50,
    }


@app.get("/api/companies")
def list_companies(db: Session = Depends(get_db)):
    return [company_to_dict(c) for c in db.query(models.Company).all()]


@app.post("/api/companies", status_code=201)
def create_company(payload: CompanyPayload, db: Session = Depends(get_db)):
    company = models.Company(**payload.model_dump())
    db.add(company)
    db.commit()
    db.refresh(company)
    return company_to_dict(company)


@app.put("/api/companies/{company_id}")
def update_company(company_id: int, payload: CompanyPayload, db: Session = Depends(get_db)):
    company = db.get(models.Company, company_id)
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")
    for field, value in payload.model_dump().items():
        setattr(company, field, value)
    db.commit()
    return company_to_dict(company)


@app.patch("/api/companies/{company_id}")
def patch_company(company_id: int, payload: CompanyEnabledPatch, db: Session = Depends(get_db)):
    company = db.get(models.Company, company_id)
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")
    company.enabled = payload.enabled
    db.commit()
    return company_to_dict(company)


@app.delete("/api/companies/{company_id}", status_code=204)
def delete_company(company_id: int, db: Session = Depends(get_db)):
    company = db.get(models.Company, company_id)
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")
    db.delete(company)
    db.commit()


# --- Jobs ---

STATUS_ORDER = {
    "received_offer": 0,
    "interviewed": 1,
    "invited_for_interview": 2,
    "applied": 3,
    "interested": 4,
    "not_interested": 5,
    "no_longer_under_consideration": 6,
}


def job_to_dict(job: models.Job) -> dict:
    return {
        "id": job.id,
        "title": job.title,
        "location": job.location,
        "job_id": job.job_id,
        "url": job.url,
        "date_posted": job.date_posted,
        "team": job.team,
        "company_id": job.company_id,
        "company_name": job.company.name if job.company else "",
        "company_logo": job.company.logo_url if job.company else None,
        "status": job.status,
        "referral_status": job.referral_status,
        "referral_contact": job.referral_contact,
        "newly_found": job.newly_found,
        "date_added": job.date_added.isoformat() if job.date_added else None,
        "external_job_id": job.external_job_id,
        "base_pay": job.base_pay,
        "role_type": job.role_type,
        "date_applied": job.date_applied,
        "description": job.description,
    }


@app.get("/api/jobs")
def list_jobs(db: Session = Depends(get_db)):
    jobs = db.query(models.Job).join(models.Company).all()
    jobs.sort(key=lambda j: (j.company.name, STATUS_ORDER.get(j.status, 3)))
    return [job_to_dict(j) for j in jobs]


class JobPatch(BaseModel):
    status: Optional[str] = None
    referral_status: Optional[str] = None
    referral_contact: Optional[str] = None
    newly_found: Optional[bool] = None
    date_applied: Optional[str] = None


@app.delete("/api/jobs/{job_id}", status_code=204)
def delete_job(job_id: int, db: Session = Depends(get_db)):
    job = db.get(models.Job, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    db.delete(job)
    db.commit()


@app.patch("/api/jobs/{job_id}")
def patch_job(job_id: int, payload: JobPatch, db: Session = Depends(get_db)):
    job = db.get(models.Job, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(job, field, value)
    db.commit()
    db.refresh(job)
    return job_to_dict(job)


# --- Manual job creation ---

class LinkedInFetchPayload(BaseModel):
    url: str


class JobCreate(BaseModel):
    title: str
    company_id: Optional[int] = None
    company_name: Optional[str] = None
    location: str = ""
    team: Optional[str] = None
    job_id: Optional[str] = None
    url: Optional[str] = None
    date_posted: Optional[str] = None
    description: Optional[str] = None
    external_job_id: Optional[str] = None
    base_pay: Optional[str] = None
    role_type: Optional[str] = None


@app.post("/api/jobs/fetch-linkedin")
def fetch_linkedin(payload: LinkedInFetchPayload):
    try:
        return fetch_job_from_url(payload.url)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


@app.post("/api/jobs", status_code=201)
def create_job(payload: JobCreate, db: Session = Depends(get_db)):
    company_id = payload.company_id
    if not company_id and payload.company_name:
        company = db.query(models.Company).filter(
            func.lower(models.Company.name) == payload.company_name.strip().lower()
        ).first()
        if not company:
            company = models.Company(
                name=payload.company_name.strip(),
                linkedin_keywords="",
                location_filter="",
                title_keywords="",
                enabled=True,
            )
            db.add(company)
            db.commit()
            db.refresh(company)
        company_id = company.id

    if not company_id:
        raise HTTPException(status_code=400, detail="company_id or company_name required")

    job_id = payload.job_id or f"manual-{uuid.uuid4().hex[:12]}"

    # Dedup: if a real LinkedIn job_id already exists, return it
    if not job_id.startswith("manual-"):
        existing = db.query(models.Job).filter(models.Job.job_id == job_id).first()
        if existing:
            return job_to_dict(existing)

    # Auto-extract structured fields from description if not provided
    desc = payload.description or ""
    external_job_id = payload.external_job_id or _extract_job_id(desc)
    base_pay = payload.base_pay or _extract_base_pay(desc)
    role_type = payload.role_type or _extract_role_type(desc)

    job = models.Job(
        title=payload.title,
        company_id=company_id,
        location=payload.location or "",
        team=payload.team,
        job_id=job_id,
        url=payload.url or "",
        date_posted=payload.date_posted or "",
        description=desc or None,
        external_job_id=external_job_id,
        base_pay=base_pay,
        role_type=role_type,
        newly_found=False,
        status="interested",
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    return job_to_dict(job)


# --- Scraper ---

@app.post("/api/scrape")
def scrape(db: Session = Depends(get_db)):
    new_jobs = run_all_scrapers(db)
    return {"new_jobs": new_jobs}
