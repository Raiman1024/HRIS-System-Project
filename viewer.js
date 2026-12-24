// Hidden accounts (owner, 2026-11-11). A hidden account (users.is_hidden = 1) is an ordinary admin account - role
// 'admin', with full power - that is only kept out of the Employees accounts list (withoutHidden, used by
// /api/employees). It is NOT anonymous: whatever it changes is recorded with its name, exactly like any other admin
// (adjusted_by_name, decided_by_name and the rest all come from the signed-in name), so its actions stay on the record
// and can be traced to it - it is simply not advertised in the accounts list. The account is created straight in the
// database, not in code.
const withoutHidden = (rows) => (Array.isArray(rows) ? rows.filter((row) => !Number(row && row.is_hidden)) : rows);

module.exports = { withoutHidden };
