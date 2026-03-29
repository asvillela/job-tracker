from sqlalchemy import Column, Integer, String, Text, Boolean, DateTime, ForeignKey, UniqueConstraint
from sqlalchemy.orm import relationship
from datetime import datetime
from database import Base


class Profile(Base):
    __tablename__ = "profiles"

    id = Column(Integer, primary_key=True, index=True)
    experience_summary = Column(Text)
    cv_text = Column(Text)
    cv_filename = Column(String, nullable=True)


class Company(Base):
    __tablename__ = "companies"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String)
    linkedin_keywords = Column(String)
    location_filter = Column(String)
    title_keywords = Column(String)
    logo_url = Column(String, nullable=True)
    enabled = Column(Boolean, default=True)
    max_results = Column(Integer, default=50, nullable=True)

    jobs = relationship("Job", back_populates="company")


class Job(Base):
    __tablename__ = "jobs"
    __table_args__ = (UniqueConstraint("job_id", "company_id"),)

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String)
    location = Column(String)
    job_id = Column(String)
    url = Column(String)
    date_posted = Column(String)
    team = Column(String, nullable=True)
    company_id = Column(Integer, ForeignKey("companies.id"))
    status = Column(String, nullable=True)
    referral_status = Column(String, nullable=True)
    referral_contact = Column(String, nullable=True)
    newly_found = Column(Boolean, default=True)
    date_added = Column(DateTime, default=datetime.utcnow)
    external_job_id = Column(String, nullable=True)
    base_pay = Column(String, nullable=True)
    role_type = Column(String, nullable=True)  # individual_contributor | people_manager
    date_applied = Column(String, nullable=True)
    description = Column(Text, nullable=True)

    company = relationship("Company", back_populates="jobs")
