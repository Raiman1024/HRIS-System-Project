# HRIS System Project

A web-based Human Resources Information System (HRIS). Employees record their attendance, file leave and overtime, and
see their payslips; admins review the filings, manage accounts and prepare payroll. It has its own layouts for computers
and phones.

## Features

### Employees
- **Dashboard:** today's shift, the next payday, waiting filings and leave credits
- **Attendance:** Time In / Time Out with a photo, a monthly summary and a calendar
- **Filings:** leave requests, overtime and incident reports, each with its history and status
- **Payroll:** payslips for each pay period, which can be viewed and signed online
- **Announcements and notifications:** company news, events and holidays, with posts to acknowledge

### Admin
- **Dashboard:** who is in, late, absent or on leave, and what is waiting for review
- **Employees:** accounts, attendance records and corrections, and an Excel download
- **Payroll:** pay setup, payslips for the 15th and the 30th, and 13th month pay
- **Reviews:** approve or decline leave and overtime, and resolve incident reports
- **Announcements:** post news, events and polls on a calendar
- **Maintenance mode:** pause the system for employees while they can still time in and out

## Built with

| Part | Technology |
|---|---|
| Server | Node.js, Express |
| Database | SQLite (built into Node.js, saved as one file) |
| Pages | HTML, CSS and JavaScript, with no framework |
| Excel files | ExcelJS |
| Also included | Three.js, PDF.js |

## How to run it

### 1. What you need
- [Node.js](https://nodejs.org) **24 or newer** (check with `node --version`)
- [Git](https://git-scm.com), or use **Code > Download ZIP** on GitHub

No database program such as MySQL or XAMPP is needed.

### 2. Get the project

```bash
git clone https://github.com/Raiman1024/HRIS-System-Project.git
cd HRIS-System-Project
```

### 3. Install and start

```bash
npm install
npm start
```

### 4. Open it

Go to **http://localhost:3000** and sign in with a sample account:

| Account | Username | Password |
|---|---|---|
| Admin | `admin` | `admin123` |
| Employee | `employee` | `employee123` |

The first start creates the database with these two accounts. **Change both passwords before any real use.**

To stop the server, press `Ctrl + C` in its window.

### Using the camera on a phone

Phones allow the camera only on a secure (https) address. With the phone on the same network, open
`https://YOUR-PC-IP:3443`. The certificate is made by the server itself, so the browser shows a warning the first time.

## Settings (optional)

Copy `.env.example` to `.env` and add only what you want to change:

| Setting | What it does | Default |
|---|---|---|
| `PORT` | The address's port | `3000` |
| `HTTPS_PORT` | The secure address's port | `3443` |
| `DB_FILE` | The database file | `data/hr.sqlite` |
| `PAYROLL_PHOTOS=off` | Turns off the saved payslip pictures (they need Edge or Chrome) | on |
| `AUTO_PAYROLL=off` | Turns off automatic payroll | on |

## Commands

| Command | What it does |
|---|---|
| `npm start` | Starts the server |
| `npm run dev` | Starts it and restarts when a code file changes |
| `npm run init-db` | Creates the database without starting the server |
| `npm run export-db` | Saves an Excel copy of the database |

## Project structure

```
server.js     The server and its main routes
*.js          One file per feature: payslips, overtime, holidays, notifications, ...
public/       The pages, styles and browser scripts
scripts/      Database and maintenance tools
sql/          The database tables (schema.sql)
data/         The database and uploaded files (made on first start, never on GitHub)
```

## Privacy

This repository has no employee data. `.gitignore` keeps out `.env`, the database and uploaded files; please keep it
that way.
