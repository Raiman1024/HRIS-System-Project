// The clock the payroll reads: attendance checks, the automatic payroll and the payslips that follow attendance.
// It is the real time. Only a test copy of the server (started with AUTO_PAYROLL_TEST=1) can set it, through a run
// request, so a test can let days pass; nothing else can.
let testClock = null;
const now = () => testClock || new Date();
function setTestClock(value) {
  if (process.env.AUTO_PAYROLL_TEST !== '1' || typeof value !== 'string') return false;
  const at = new Date(value);
  testClock = Number.isNaN(at.getTime()) ? null : at;
  return true;
}
module.exports = { now, setTestClock };
