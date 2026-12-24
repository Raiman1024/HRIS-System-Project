CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(255) NOT NULL,
  username VARCHAR(100) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  role VARCHAR(50) NOT NULL DEFAULT 'employee',
  employee_number VARCHAR(100),
  department VARCHAR(100),
  position VARCHAR(100),
  branch_account VARCHAR(100),
  employment_type VARCHAR(100),
  date_hired DATE,
  employment_status VARCHAR(100) DEFAULT 'Active',
  contact_number VARCHAR(50),
  address TEXT,
  emergency_contact VARCHAR(255),
  emergency_number VARCHAR(50),
  tin VARCHAR(50),
  philhealth VARCHAR(100),
  nbi_clearance VARCHAR(100),
  resume VARCHAR(255),
  pagibig VARCHAR(100),
  sss VARCHAR(100),
  profile_image MEDIUMTEXT,
  salary_per_day DECIMAL(10,2) DEFAULT 0.00,
  transport_allowance_per_day DECIMAL(10,2) DEFAULT 0.00,
  incentive_amount DECIMAL(10,2) DEFAULT 0.00,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS employee_number VARCHAR(100),
  ADD COLUMN IF NOT EXISTS department VARCHAR(100),
  ADD COLUMN IF NOT EXISTS position VARCHAR(100),
  ADD COLUMN IF NOT EXISTS branch_account VARCHAR(100),
  ADD COLUMN IF NOT EXISTS employment_type VARCHAR(100),
  ADD COLUMN IF NOT EXISTS date_hired DATE,
  ADD COLUMN IF NOT EXISTS employment_status VARCHAR(100) DEFAULT 'Active',
  ADD COLUMN IF NOT EXISTS contact_number VARCHAR(50),
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS emergency_contact VARCHAR(255),
  ADD COLUMN IF NOT EXISTS emergency_number VARCHAR(50),
  ADD COLUMN IF NOT EXISTS tin VARCHAR(50),
  ADD COLUMN IF NOT EXISTS philhealth VARCHAR(100),
  ADD COLUMN IF NOT EXISTS nbi_clearance VARCHAR(100),
  ADD COLUMN IF NOT EXISTS nbi_clearance_name VARCHAR(255),
  ADD COLUMN IF NOT EXISTS nbi_clearance_data LONGTEXT,
  ADD COLUMN IF NOT EXISTS resume VARCHAR(255),
  ADD COLUMN IF NOT EXISTS pagibig VARCHAR(100),
  ADD COLUMN IF NOT EXISTS sss VARCHAR(100),
  ADD COLUMN IF NOT EXISTS profile_image MEDIUMTEXT,
  ADD COLUMN IF NOT EXISTS salary_per_day DECIMAL(10,2) DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS transport_allowance_per_day DECIMAL(10,2) DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS incentive_amount DECIMAL(10,2) DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS middle_name VARCHAR(100),
  ADD COLUMN IF NOT EXISTS suffix VARCHAR(20),
  ADD COLUMN IF NOT EXISTS birth_date DATE,
  ADD COLUMN IF NOT EXISTS gender VARCHAR(20),
  ADD COLUMN IF NOT EXISTS civil_status VARCHAR(30),
  ADD COLUMN IF NOT EXISTS emergency_relationship VARCHAR(50),
  ADD COLUMN IF NOT EXISTS resume_name VARCHAR(255),
  ADD COLUMN IF NOT EXISTS barangay_clearance VARCHAR(255),
  ADD COLUMN IF NOT EXISTS barangay_clearance_name VARCHAR(255),
  ADD COLUMN IF NOT EXISTS police_clearance VARCHAR(255),
  ADD COLUMN IF NOT EXISTS police_clearance_name VARCHAR(255),
  ADD COLUMN IF NOT EXISTS sick_leave_total DECIMAL(5,1) NOT NULL DEFAULT 15.0,
  ADD COLUMN IF NOT EXISTS vacation_leave_total DECIMAL(5,1) NOT NULL DEFAULT 15.0,
  ADD COLUMN IF NOT EXISTS sil_leave_total DECIMAL(5,1) NOT NULL DEFAULT 5.0;
-- A developer account (developer.js, owner 2026-11-09): an admin account that sees every value as ********* and
-- cannot touch accounts. 0 for every account that existed before.
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_developer TINYINT(1) NOT NULL DEFAULT 0;
-- A hidden account (viewer.js, owner 2026-11-11): a full admin account that is left out of the accounts list; whatever
-- it changes is recorded under its name, like any admin. Made straight in the database, never in code. 0 before.
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_hidden TINYINT(1) NOT NULL DEFAULT 0;
-- An employee's 201 file (owner, 2026-11-19: "add 201 file" next to the NBI clearance): one document, like the
-- clearances - the saved file's address (file_201, data/employee-files/201/) and its own name. Empty before.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS file_201 VARCHAR(255),
  ADD COLUMN IF NOT EXISTS file_201_name VARCHAR(255);

CREATE TABLE IF NOT EXISTS attendance (
  id INT AUTO_INCREMENT PRIMARY KEY,
  employee_id INT NOT NULL,
  attendance_type VARCHAR(50) NOT NULL,
  notes TEXT,
  image_data LONGTEXT,
  image_path VARCHAR(255),
  timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE attendance
  ADD COLUMN IF NOT EXISTS image_data LONGTEXT;
ALTER TABLE attendance
  ADD COLUMN IF NOT EXISTS image_path VARCHAR(255);
ALTER TABLE attendance
  MODIFY COLUMN image_data LONGTEXT;

-- (password_reset_requests and recovery_requests were the forgot-password pages' tables; removed with them on
-- 2026-12-04 and no longer made. A database made before keeps them, unused.)

CREATE TABLE IF NOT EXISTS leave_requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  employee_id INT NOT NULL,
  leave_type VARCHAR(100) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  reason TEXT,
  status VARCHAR(50) NOT NULL DEFAULT 'Pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Half Day requests record one date plus the time of the half day.
ALTER TABLE leave_requests
  ADD COLUMN IF NOT EXISTS leave_time TIME NULL;

-- Review timeline shown to the employee: when an admin first opened the request, and when it was decided.
ALTER TABLE leave_requests
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMP NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS decided_at TIMESTAMP NULL DEFAULT NULL;

-- An approved leave the admin cancelled (status "Cancelled"): when, and the reason the employee sees. The approval's
-- own note and date stay as they were.
ALTER TABLE leave_requests
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMP NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS cancel_note TEXT NULL;

CREATE TABLE IF NOT EXISTS incident_reports (
  id INT AUTO_INCREMENT PRIMARY KEY,
  employee_id INT NOT NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  evidence_name VARCHAR(255) NULL,
  evidence_data TEXT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'Submitted',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS announcements (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS announcement_replies (
  id INT AUTO_INCREMENT PRIMARY KEY,
  announcement_id INT NOT NULL,
  employee_id INT NOT NULL,
  employee_name VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  is_notified BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
-- Announcement comments (owner asked 2026-10-19: a comment section like Facebook, every employee sees it; each comment a
-- conversation its writer and the admin continue). A row is a comment (parent_id empty) or a message in a comment's
-- conversation (parent_id = that comment). employee_id is the employee whose comment or conversation it is (so it leaves
-- with them); author_id and from_admin say who wrote it, employee_name the writer's name; edited_at shows "Edited".
ALTER TABLE announcement_replies
  ADD COLUMN IF NOT EXISTS edited_at TIMESTAMP NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS parent_id INT NULL,
  ADD COLUMN IF NOT EXISTS from_admin BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS author_id INT NULL,
  ADD INDEX IF NOT EXISTS announcement_replies_thread (announcement_id, parent_id);
-- (an employee's comment from before these columns was written by that employee)
UPDATE announcement_replies SET author_id = employee_id WHERE author_id IS NULL AND from_admin = FALSE;

INSERT INTO users (full_name, username, password, email, role, employee_number, salary_per_day, transport_allowance_per_day, incentive_amount)
SELECT 'Admin User', 'admin', 'admin123', 'admin@company.com', 'admin', 'ADM-001', 800.00, 50.00, 100.00
WHERE NOT EXISTS (SELECT 1 FROM users WHERE username = 'admin' OR role = 'admin')
  -- the starter admin is only for a system with no admin yet: renaming or removing it must not bring admin / admin123
  -- back at the next restart (2026-10-14). The server names any account still on its starter password in its log.
  ;

INSERT INTO users (full_name, username, password, email, role, employee_number, salary_per_day, transport_allowance_per_day, incentive_amount)
SELECT 'Employee User', 'employee', 'employee123', 'employee@company.com', 'employee', 'EMP-001', 600.00, 40.00, 0.00
WHERE NOT EXISTS (SELECT 1 FROM users WHERE username = 'employee')
  -- the sample employee is only for a system with no employees yet: once HR removes it, a restart must not bring it back
  AND NOT EXISTS (SELECT 1 FROM users WHERE role = 'employee');

-- (the starter accounts' pay is set when they are made, above; it was set again on every start until 2026-10-20, so a
-- rate the admin changed for the "admin" or "employee" account went back to these numbers at each restart)

INSERT INTO announcements (title, content)
SELECT 'Welcome to the HR Platform', 'Please review your dashboard and submit your first attendance entry.'
WHERE NOT EXISTS (SELECT 1 FROM announcements WHERE title = 'Welcome to the HR Platform');

INSERT INTO announcements (title, content)
SELECT 'Leave Filing Reminder', 'Submit leave requests at least 3 days before your intended leave date.'
WHERE NOT EXISTS (SELECT 1 FROM announcements WHERE title = 'Leave Filing Reminder');

-- Profile photos contain base64 image data and must exceed the TEXT size limit.
ALTER TABLE users MODIFY COLUMN profile_image MEDIUMTEXT;

CREATE TABLE IF NOT EXISTS announcement_attachments (announcement_id INT PRIMARY KEY, name VARCHAR(255) NOT NULL, mime VARCHAR(80) NOT NULL, data MEDIUMBLOB NULL, file_name VARCHAR(80) NULL);
-- The attachment is a file in data/announcement-files (announcement-files.js, 2026-10-26); data holds it only until it is moved there.
ALTER TABLE announcement_attachments ADD COLUMN IF NOT EXISTS file_name VARCHAR(80) NULL;
ALTER TABLE announcement_attachments MODIFY COLUMN data MEDIUMBLOB NULL;
