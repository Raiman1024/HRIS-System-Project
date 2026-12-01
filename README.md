# HRIS-System-Project

A web-based Human Resources Information System covering payroll, attendance, leaves, overtime, incidents, announcements, and employee management, backed by a Node.js server and SQL database.

## Features

* **Employee & Admin Management:** Employee registration, profiles, removal/restoration, starter accounts, password/username recovery, and admin dashboards
* **Attendance & Time Tracking:** Time-in/time-out views, attendance photo verification, late rules, Saturday pay, attendance adjustments, exports, and Philippine holiday support
* **Payroll & Payslips:** Automated payroll runs, pay setup and schedules, payslip generation, editing, printing, signing, and photo/record tracking
* **Leaves, Overtime & Incidents:** Leave requests and credits, overtime tracking, and workplace incident reporting
* **Announcements & Notifications:** Company announcements with attachments and acknowledgements, calendar views, and user notifications
* **Local Security & Utilities:** Local HTTPS support (`https-door.js`, `scripts/local-https.js`, `hr-local-ca.crt`), database initialization/export/maintenance scripts, and bundled PDF.js and Three.js assets

## Project Structure

* `server.js` — Main application server entry point
* `sql/schema.sql` — Database schema definition
* `*.js` (root) — Core modules for payroll, payslips, attendance, leaves/overtime, notifications, announcements, security, and employee lifecycle
* `public/` — Web and mobile HTML, CSS, and client-side JavaScript interfaces, static assets, and `vendor/` (`pdfjs`, `three`)
* `scripts/` — Database setup, export, maintenance, password hashing, and restoration utilities

## Setup & Configuration

1. Review `package.json`, `.env.example`, `SERVER-SETUP.md`, and `README-DB-SETUP.md` for runtime dependencies, environment variables, and database setup.
2. Initialize the database using `sql/schema.sql` and `scripts/init-db.js`.
3. Configure local HTTPS if needed via `scripts/local-https.js`, `https-door.js`, and `public/hr-local-ca.crt`, then start the application with `server.js`.

## Running the Program

1. **Install dependencies and review setup guides:** Check `package.json`, `SERVER-SETUP.md`, and `README-DB-SETUP.md`, then install the required Node.js packages.
2. **Configure environment variables:** Copy `.env.example` to `.env` and fill in the required configuration values.
3. **Initialize the database:** Apply `sql/schema.sql` and run `scripts/init-db.js` to set up the database tables.
4. **Set up local HTTPS (if applicable):** Use `scripts/local-https.js`, `https-door.js`, and `public/hr-local-ca.crt` if running over local HTTPS.
5. **Start the server:** Run `server.js` (or the start script defined in `package.json`) and open the web interface from `public/` in your browser.
