# JobAI 2.0 — AI-powered Career Development SaaS (React + Vite + Node + MySQL)

JobAI is a modern, responsive, and accessible AI career platform engineered in **React.js with Vite**. Originally built using vanilla HTML/CSS/JavaScript, this complete migration demonstrates the core concepts taught in **Front End Engineering-II (Lectures 1–72)** for academic evaluation and professional deployment.

---

## 🚀 Key Features

### JobAI 2.0 additions
- **TrustScan**: rule-based screening for common suspicious job-posting signals, with evidence, safety advice, risk score and persistent scan history. It is not a verification or fraud verdict.
- **Career Copilot**: secure backend-configured OpenAI-compatible chat endpoint. Requires an operator-provided AI key.
- **Plans & Billing foundation**: Free/Pro/Premium catalogue, monthly usage counters and server-side limits for TrustScan/Copilot. A development-only plan preview is available only when explicitly enabled. No real payments are collected.
- New additive MySQL tables for TrustScan reports, subscriptions, usage and AI conversation storage.

See `CHANGELOG.md`, `TESTING_REPORT.md`, `PAYMENT_SETUP.md`, `ADMIN_SETUP.md` and `DEPLOYMENT.md` for implementation status and release blockers.



1. **Animated Website Loading Page (`/loading`)**: Ambient floating particles, glowing emblem, circular 0–100% progress counter, dynamic phase descriptions, and skip/replay/demo controls.
2. **Interactive Login Page (`/login`)**: Form validation, show/hide password visibility toggle, ⚡ instant 1-click demo login, autofill button, and remember-me persistence.
3. **Comprehensive Sign Up Page (`/signup`)**: Real-time password strength meter (Weak/Medium/Strong with color indicators), target career goal selector, terms agreement, and sample autofill.
4. **Dedicated Navigation Access**: Visible sidebar section (`AUTH & INTRO PAGES`) and Topbar profile menu providing immediate 1-click access to Loading Screen, Login Page, Sign Up Page, and Sign Out.
5. **Dashboard Analytics**: Real-time score rings (Resume Score, ATS Score, Jobs Matched, Profile Readiness), score breakdown, skill gap progress bars, top recommendations.
6. **AI Resume Analyzer**: Drag-and-drop file upload (PDF, DOCX, TXT) up to 5MB, keyword taxonomy matching, ATS scoring (0–100), gap identification, and text report export.
7. **Resume Builder**: Live two-way editing, multiple templates (Modern Tech & Classic Clean), and one-click styled **PDF export** via jsPDF.
8. **AI Job Matcher**: Real-time comparison between raw job descriptions and verified resume skills with multi-segment compatibility bars.
9. **Job Discovery & Search**: 20 preloaded tech positions, debounced search, multi-location filters, criteria sorting, bookmarking, and pagination.
10. **Application Pipeline Tracker**: Full **CRUD** tracking (Add, View, Edit Status, Remove), interactive status tabs, and notes.
11. **Technical Interview Preparation**: 8 technical tracks (Java, DSA, DBMS, OOP, SQL, OS, Networks, JavaScript) + open-ended answer recording mode with automated keyword evaluation.
12. **Skill Assessment & Certification**: 6 structured technical skill tests with live scoring, progress bars, and completion badges.
13. **Career Roadmap**: Interactive milestones timeline, dynamic progress calculation, and custom career goal modal editor.
14. **Settings & Profile Hub**: Complete personal information, career preferences, notification toggles, synchronized avatar initials, and secure session management.
15. **Functional Dark Mode**: CSS custom properties (`:root` / `.dark-mode`) toggleable across all components without screen flickering.
16. **🗄️ MySQL 8 Database + REST API**: Accounts (hashed passwords), jobs catalog, bookmarks, applications, resume analyses, skill/interview scores, roadmap, settings and activity logs are stored in MySQL. See `DATABASE.md`.
17. **📊 Live Insights Dashboard (NEW)**: SQL-powered application funnel, skill-score trend, resume-score trend and activity timeline.
18. **🕘 Resume Version History (NEW)**: every analysis is saved — compare scores over time, restore or delete earlier versions.
19. **🔎 MySQL Database Explorer (`/database`)**: browse live tables, columns, keys and relationships, and practise SQL (`SELECT`/`JOIN`/`GROUP BY`) in a per-user read-only playground — ideal for viva demos.
20. **🔐 Data & Privacy Controls (NEW)**: download all your data as JSON, reset it, or delete your account (cascade delete) from Settings.
21. **Application CSV Export**: export the currently selected application pipeline view to a spreadsheet-friendly CSV file.
22. **Academic Evaluation Artifacts**: Includes `SYLLABUS_MAPPING.md` and `VIVA_GUIDE.md` for university presentation.

---

## 🛠️ Technology Stack

- **Framework**: React 19 (JSX, Functional Components)
- **Build Tool**: Vite
- **Routing**: React Router DOM v6 (Nested Routes, Protected Routes, 404 Catch-All)
- **Database**: MySQL 8 (`mysql2`) behind a Node.js REST API (`server/`)
- **State Management**: React Context API (`AuthContext`, `ThemeContext`, `JobContext`, `ResumeContext`, `ToastContext`)
- **Styling**: Vanilla CSS3 (CSS Variables, Flexbox, CSS Grid, Mobile-First Media Queries)
- **Icons**: Lucide React
- **PDF Generation**: jsPDF
- **Document Processing**: Mammoth.js (DOCX parsing)

---

## 💻 How to Run Locally

For the expanded setup and environment variables, see `INSTALLATION.md` and `ENVIRONMENT_VARIABLES.md`.

### 1. Start MySQL and configure credentials
Start MySQL Server, copy `.env.example` to `.env`, and enter your local MySQL username/password. See `DATABASE.md`.

### 2. Navigate to the project directory
```bash
cd JOBAI_FINAL
```

### 3. Install dependencies
```bash
npm install
```

### 4. Start development server (MySQL API + React app together)
```bash
npm run dev
```
Requires **Node.js 22.13 or newer** and a running MySQL Server. Open your browser at `http://localhost:5173`. The API runs on `http://localhost:3001` (check `http://localhost:3001/api/health`). The database and tables are created automatically on first run.

### 5. Build & serve for production
```bash
npm start      # builds the app, then serves app + API from http://localhost:3001
```

---

## 🎓 Academic Documents Included

- **`SYLLABUS_MAPPING.md`**: Maps each lecture topic (Lectures 1–72) directly to the corresponding React components and code examples.
- **`DATABASE.md`**: schema, ER summary, REST endpoints and security notes.
- **`database/mysql_schema.sql`**: standalone MySQL 8 schema for inspection in MySQL Workbench.
- **`VIVA_GUIDE.md`**: 25+ essential viva questions (including new database questions), concise answers, and practical examiner demonstration tips.

---

## 👤 Default Demo Credentials
- **Email**: `sujal@example.com`
- **Password**: `password123`
*(A quick-fill button is also provided directly on the Login page for rapid demonstration).*


## JobAI 2.0 launch readiness

This package is an enhanced development foundation, **not yet a production-ready paid SaaS**. TrustScan is heuristic-only. Career Copilot requires an operator AI key. Plan usage enforcement currently covers TrustScan and Copilot. Razorpay checkout/webhooks, admin RBAC/dashboard, verified live job feeds, OCR, full resume/job AI optimization, email verification/password reset, and complete legal/privacy workflows are still outstanding. See `TESTING_REPORT.md` before deployment.

## JobAI 2.2 update

JobAI 2.2 adds server-graded assessment attempts and detailed review endpoints, incorrect-question retry, conversation search/rename/delete, an additive assessment migration, and focused unit tests. See `docs/JOBAI_2.2_AUDIT_AND_LIMITATIONS.md` for the exact implementation boundary and known gaps. The current job catalogue still contains bundled/sample data; it is not a live job feed.

### Database scripts

After creating/configuring `.env` and ensuring MySQL 8 is running:

```bash
npm run db:migrate
npm run db:seed
npm run dev
```

`db:migrate` applies the idempotent SQL schema in `database/mysql_schema.sql`. `db:seed` inserts/updates the bundled sample jobs and does not fetch live vacancies.
