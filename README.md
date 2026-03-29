# Job Tracker

A personal full-stack job tracking app built with FastAPI and React. It connects to the Apify LinkedIn Jobs Scraper to pull live job listings for companies you care about, filters them by title keywords you define, and lets you track status (Interested / Applied / Not Interested) and referral progress (Asked / Granted) for each job — all from a clean daily-use dashboard.

## Prerequisites

- Node.js 18+
- Python 3.10+
- An [Apify](https://apify.com) account with an API token

## Setup

1. Copy the env template and fill in your token:

   ```bash
   cp backend/.env.example backend/.env
   # edit backend/.env and set APIFY_API_TOKEN=your_token_here
   ```

2. Run the start script from the project root:

   ```bash
   ./start.sh
   ```

   This installs backend dependencies, starts the FastAPI server on port 8000, and starts the Vite dev server on port 5173.

3. Open **http://localhost:5173**

## Usage

**Dashboard (`/`)**
The main view. Jobs are grouped by company and sorted within each group: Applied first (green), then Interested (blue), then Not Interested (grayed out). Use the status and referral dropdowns on each card to track progress. Click "Scan for New Jobs" to pull the latest listings from LinkedIn.

**Interests (`/interests`)**
Define the companies you want to track. For each company, set a LinkedIn search query (used as the scraper's search term), a location filter, and comma-separated title keywords used to filter results down to roles you actually care about.

**Profile (`/profile`)**
Upload your CV as a PDF and paste in an experience summary. These are stored locally and intended for future AI-assisted features such as match scoring or cover letter generation.

## Scraper notes

- Scraping is triggered manually from the Dashboard via the "Scan for New Jobs" button, which calls `POST /api/scrape`.
- The scraper runs the [Apify LinkedIn Jobs Scraper](https://apify.com/apify/linkedin-jobs-scraper) for each company using its configured keywords and location, then filters results to jobs whose titles contain any of the company's title keywords (case-insensitive).
- Jobs already in the database are skipped; only new ones are inserted.
- New jobs are highlighted in yellow with a "New" badge. This highlight persists across page loads and future scans — it is only cleared when you explicitly change a job's status away from Interested, or select a referral option (Asked or Granted).
