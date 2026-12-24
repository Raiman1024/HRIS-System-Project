// MySQL's table commands for the database file (file-database.js): sql/schema.sql and the code's own CREATE TABLE,
// ALTER TABLE and CREATE INDEX run on it as they are written for MySQL, and what the code asks about the tables
// (SHOW COLUMNS, SHOW TABLES, information_schema.TABLES / COLUMNS / STATISTICS, DATABASE()) gets MySQL's answers.
//
// How a MySQL table is kept in SQLite (scripts/copy-to-file-database.js makes the same from MySQL's own tables):
// - each column keeps MySQL's type name (INT(11), DECIMAL(12,2), DATETIME, ...), so file-database.js gives the values
//   back as mysql2 does; an AUTO_INCREMENT key becomes INTEGER PRIMARY KEY AUTOINCREMENT
// - text that MySQL compares without capitals (..._ci, this database's default) is COLLATE NOCASE; ..._bin text keeps
//   its capitals
// - DEFAULT CURRENT_TIMESTAMP is the local time; ON UPDATE CURRENT_TIMESTAMP is a trigger, "table__column__on_update"
// - as XAMPP's MariaDB is set (sql_mode without STRICT_TRANS_TABLES, explicit_defaults_for_timestamp off):
//   - a NOT NULL column with no default that an INSERT leaves out gets '' / 0 / the first ENUM value, written as
//     DEFAULT ('') - in brackets, which tells it apart from a default the table really has
//   - a TIMESTAMP is NOT NULL unless it says NULL, and a NULL put into it becomes the current time (NOT NULL ON CONFLICT
//     REPLACE); the table's first TIMESTAMP with neither a default nor ON UPDATE gets both, the current time
// - an index is named "table__index" (an index name is for the whole file in SQLite, for one table in MySQL)
// - a change SQLite cannot make in place (MODIFY, a column put FIRST or AFTER another, a default of the current time, a
//   new primary key, DROP COLUMN) rebuilds the table: a new one is made, the rows copied into it, the old one dropped and
//   the new one renamed, with the indexes, triggers and AUTO_INCREMENT number kept - all of it or none of it.
// A table command this file does not know stops with an error that says so; nothing is half done.
const NOW_LOCAL = "(datetime('now','localtime'))";
const TODAY_LOCAL = "(date('now','localtime'))";
const q = (name) => '"' + String(name).replace(/"/g, '""') + '"';
const quote = (text) => "'" + String(text).replace(/'/g, "''") + "'";
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const done = (extra = {}) => [{ fieldCount: 0, affectedRows: 0, insertId: 0, info: '', serverStatus: 0, warningStatus: 0, changedRows: 0, ...extra }, undefined];
const fieldsOf = (names) => names.map((name) => ({ name, table: '', orgName: name, columnType: null }));
const notKnown = (sql) => new Error(`The file database does not know this table command: ${String(sql).replace(/\s+/g, ' ').trim().slice(0, 160)}`);

// ---- the words of a statement (already in SQLite's quoting: 'text', "name")
const TOKEN = /\s+|'((?:[^']|'')*)'|"((?:[^"]|"")*)"|([A-Za-z_$][\w$]*)|(\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)|(\S)/y;
function tokensOf(sql) {
  const list = [];
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(sql); m; m = TOKEN.exec(sql)) {
    if (m[1] !== undefined) list.push({ kind: 'text', value: m[1].replace(/''/g, "'") });
    else if (m[2] !== undefined) list.push({ kind: 'name', value: m[2].replace(/""/g, '"') });
    else if (m[3] !== undefined) list.push({ kind: 'word', value: m[3], upper: m[3].toUpperCase() });
    else if (m[4] !== undefined) list.push({ kind: 'number', value: m[4] });
    else if (m[5] !== undefined) list.push({ kind: 'punct', value: m[5] });
  }
  return list;
}
const textOf = (list) => list.map((t) => (t.kind === 'text' ? quote(t.value) : t.kind === 'name' ? q(t.value) : t.value)).join('');

function parserOf(sql) {
  const list = tokensOf(sql);
  let at = 0;
  const p = {
    sql,
    peek: (k = 0) => list[at + k],
    next() { const t = list[at]; if (!t) throw notKnown(sql); at += 1; return t; },
    is: (...words) => words.every((w, k) => { const t = list[at + k]; return !!t && t.kind === 'word' && t.upper === w; }),
    take(...words) { if (!p.is(...words)) return false; at += words.length; return true; },
    isPunct: (ch, k = 0) => { const t = list[at + k]; return !!t && t.kind === 'punct' && t.value === ch; },
    punct(ch) { if (!p.isPunct(ch)) return false; at += 1; return true; },
    need(ch) { if (!p.punct(ch)) throw notKnown(sql); },
    // a table or column name (db.table gives the table)
    name() {
      let t = p.next();
      if (t.kind !== 'name' && t.kind !== 'word') throw notKnown(sql);
      while (p.isPunct('.')) { at += 1; t = p.next(); if (t.kind !== 'name' && t.kind !== 'word') throw notKnown(sql); }
      return t.value;
    },
    value() { const t = p.next(); if (t.kind === 'punct') throw notKnown(sql); return t.value; },
    end() { p.punct(';'); if (at < list.length) throw notKnown(sql); },
    get finished() { return at >= list.length || (at === list.length - 1 && p.isPunct(';')); }
  };
  return p;
}

// ---- columns as MariaDB makes them
const INT_WIDTHS = { TINYINT: [4, 3], SMALLINT: [6, 5], MEDIUMINT: [9, 8], INT: [11, 10], BIGINT: [20, 20] };
const isText = (type) => /^(CHAR|VARCHAR|TINYTEXT|TEXT|MEDIUMTEXT|LONGTEXT)\b/i.test(type);
const isBlob = (type) => /^(BINARY|VARBINARY|TINYBLOB|BLOB|MEDIUMBLOB|LONGBLOB)\b/i.test(type);
const isTimestamp = (column) => /^TIMESTAMP\b/i.test(column.type);

function typeOf(p) {
  let base = p.next();
  if (base.kind !== 'word') throw notKnown(p.sql);
  base = base.upper;
  if (base === 'DOUBLE') p.take('PRECISION');
  const args = [];
  if (p.punct('(')) {
    do { const t = p.next(); if (t.kind !== 'number' && t.kind !== 'text') throw notKnown(p.sql); args.push(t.value); } while (p.punct(','));
    p.need(')');
  }
  let unsigned = false;
  for (;;) { if (p.take('UNSIGNED') || p.take('ZEROFILL')) unsigned = true; else if (!p.take('SIGNED')) break; }
  if (base === 'INTEGER') base = 'INT';
  if (base === 'BOOL' || base === 'BOOLEAN') return { type: 'TINYINT(1)' };
  if (INT_WIDTHS[base]) return { type: `${base}(${args[0] || INT_WIDTHS[base][unsigned ? 1 : 0]})` };
  if (['DECIMAL', 'DEC', 'NUMERIC', 'FIXED'].includes(base)) return { type: `DECIMAL(${args[0] || 10},${args[1] || 0})` };
  if (base === 'ENUM' || base === 'SET') return { type: 'TEXT', kind: base, members: args };
  if (base === 'JSON') return { type: 'LONGTEXT', collate: 'utf8mb4_bin' };
  if (base === 'CHAR' || base === 'BINARY' || base === 'BIT') return { type: `${base}(${args[0] || 1})` };
  if (base === 'REAL') base = 'DOUBLE';
  if (base === 'YEAR') return { type: 'YEAR(4)' };
  if (['NATIONAL', 'CHARACTER', 'NCHAR', 'NVARCHAR', 'LONG', 'GEOMETRY', 'POINT', 'INET6', 'UUID'].includes(base)) throw notKnown(p.sql);
  return { type: args.length ? `${base}(${args.join(',')})` : base };
}

// DEFAULT x / ON UPDATE x, as said
function defaultOf(p) {
  if (p.punct('(')) { const inner = defaultOf(p); p.need(')'); return inner; }
  let sign = '';
  if (p.punct('-')) sign = '-'; else p.punct('+');
  const t = p.next();
  if (t.kind === 'text' && !sign) return { kind: 'text', value: t.value };
  if (t.kind === 'number') return { kind: 'number', value: sign + t.value };
  if (t.kind === 'word' && !sign) {
    if (t.upper === 'NULL') return { kind: 'null' };
    if (t.upper === 'TRUE' || t.upper === 'FALSE') return { kind: 'number', value: t.upper === 'TRUE' ? '1' : '0' };
    if (['NOW', 'CURRENT_TIMESTAMP', 'LOCALTIMESTAMP', 'LOCALTIME', 'CURDATE', 'CURRENT_DATE'].includes(t.upper)) {
      if (p.punct('(')) { if (p.peek() && p.peek().kind === 'number') p.next(); p.need(')'); }
      return { kind: /DATE/.test(t.upper) ? 'today' : 'now' };
    }
  }
  throw notKnown(p.sql);
}
// that default as the file keeps it, for this column's type (as MariaDB shows it: 0.00 for a DECIMAL(12,2), '5' for text)
function defaultSql(column, said) {
  if (!said) return undefined;
  if (said.kind === 'null') return 'NULL';
  if (said.kind === 'now') return NOW_LOCAL;
  if (said.kind === 'today') return TODAY_LOCAL;
  if (isText(column.type) || isBlob(column.type) || /^(DATE|DATETIME|TIMESTAMP|TIME)\b/.test(column.type)) return quote(said.value);
  const number = Number(said.value);
  if (!Number.isFinite(number)) return '0';
  const decimal = /^DECIMAL\(\d+,(\d+)\)$/.exec(column.type);
  if (decimal) return number.toFixed(Number(decimal[1]));
  if (/^(TINYINT|SMALLINT|MEDIUMINT|INT|BIGINT|BIT|YEAR)\b/.test(column.type)) return String(Math.trunc(number));
  return said.kind === 'number' ? said.value : String(number);
}
// what MariaDB (not strict) puts in a NOT NULL column with no default that an INSERT leaves out - in brackets
function implicitOf(column) {
  if (column.members) return column.kind === 'ENUM' && column.members.length ? `(${quote(column.members[0])})` : "('')";
  if (isText(column.type)) return "('')";
  if (isBlob(column.type)) return "(X'')";
  if (/^DATETIME\b/.test(column.type) || isTimestamp(column)) return "('0000-00-00 00:00:00')";
  if (/^DATE\b/.test(column.type)) return "('0000-00-00')";
  if (/^TIME\b/.test(column.type)) return "('00:00:00')";
  return '(0)';
}

function columnOf(p, name) {
  const column = { name, ...typeOf(p), notNull: false, saidNull: false, said: undefined, auto: false, primary: false, unique: false, onUpdate: false, charset: null };
  for (;;) {
    if (p.take('NOT', 'NULL')) column.notNull = true;
    else if (p.take('NULL')) column.saidNull = true;
    else if (p.take('DEFAULT')) column.said = defaultOf(p);
    else if (p.take('AUTO_INCREMENT')) column.auto = true;
    else if (p.take('PRIMARY', 'KEY') || p.take('KEY')) column.primary = true;
    else if (p.take('UNIQUE')) { if (!p.take('KEY')) p.take('INDEX'); column.unique = true; }
    else if (p.take('COMMENT')) p.value();
    else if (p.take('CHARACTER', 'SET') || p.take('CHARSET')) column.charset = String(p.value()).toLowerCase();
    else if (p.take('COLLATE')) column.collate = String(p.value()).toLowerCase();
    else if (p.take('BINARY')) column.collate = 'binary';
    else if (p.take('ON', 'UPDATE')) { if (defaultOf(p).kind !== 'now') throw notKnown(p.sql); column.onUpdate = true; }
    else break;
  }
  return column;
}
// what MariaDB adds to a column the statement left unsaid. first: no TIMESTAMP comes before it in the table.
function settle(column, first, tableCi) {
  if (column.primary || column.auto) column.notNull = true;
  const ci = column.collate ? /_ci$/.test(column.collate) : column.charset ? column.charset !== 'binary' : tableCi;
  column.nocase = isText(column.type) && ci;
  column.replaceNull = false;
  let value = defaultSql(column, column.said);
  if (isTimestamp(column)) {
    if (!column.saidNull) column.notNull = true;
    if (column.notNull) {
      if (value === undefined && !column.onUpdate && first) { value = NOW_LOCAL; column.onUpdate = true; } else if (value === undefined) value = "'0000-00-00 00:00:00'";
      column.replaceNull = true;
    }
  }
  if (value === undefined) value = column.auto ? null : column.notNull ? implicitOf(column) : 'NULL';
  column.default = value;
  return column;
}

// ---- SQL for the file
function columnSql(column) {
  if (column.auto) return `${q(column.name)} INTEGER PRIMARY KEY AUTOINCREMENT`;
  let sql = `${q(column.name)} ${column.type}`;
  if (column.notNull) sql += column.replaceNull ? ' NOT NULL ON CONFLICT REPLACE' : ' NOT NULL';
  if (column.default !== null && column.default !== undefined) sql += ' DEFAULT ' + column.default;
  if (column.nocase) sql += ' COLLATE NOCASE';
  return sql;
}
function tableSql(table, model) {
  const lines = model.columns.map(columnSql);
  if (model.primary.length && !model.columns.some((c) => c.auto)) lines.push(`PRIMARY KEY (${model.primary.map(q).join(', ')})`);
  return `CREATE TABLE ${q(table)} (\n  ${lines.join(',\n  ')}\n)`;
}
const indexSql = (table, index) => `CREATE ${index.unique ? 'UNIQUE ' : ''}INDEX ${q(table + '__' + index.name)} ON ${q(table)} (${index.columns.map(q).join(', ')})`;
// ON UPDATE CURRENT_TIMESTAMP: when a row changes and the statement did not set the column itself
function triggerSql(table, columns) {
  return columns.filter((c) => c.onUpdate).flatMap((stamp) => {
    const others = columns.filter((c) => !c.onUpdate).map((c) => `NEW.${q(c.name)} IS NOT OLD.${q(c.name)}`);
    if (!others.length) return [];
    return [`CREATE TRIGGER ${q(table + '__' + stamp.name + '__on_update')} AFTER UPDATE ON ${q(table)} FOR EACH ROW`
      + ` WHEN NEW.${q(stamp.name)} IS OLD.${q(stamp.name)} AND (${others.join(' OR ')})`
      + ` BEGIN UPDATE ${q(table)} SET ${q(stamp.name)} = datetime('now','localtime') WHERE rowid = NEW.rowid; END`];
  });
}
// everything a table is made of: the table, its indexes, its triggers
const buildSql = (table, model) => [tableSql(table, model), ...model.indexes.map((index) => indexSql(table, index)), ...triggerSql(table, model.columns)];

// ---- a table of the file, read back
const storedName = (db, name) => {
  const row = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name = ? COLLATE NOCASE AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'").get(String(name));
  return row ? row.name : null;
};
const tableNames = (db) => db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY name").all().map((r) => r.name);
const hasSequences = (db) => !!db.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'sqlite_sequence'").get();
const CONSTRAINT_WORDS = new Set(['PRIMARY', 'UNIQUE', 'CHECK', 'FOREIGN', 'CONSTRAINT']);
// the definitions between the outer brackets of a CREATE TABLE, one by one
function partsOf(createSql) {
  const body = createSql.slice(createSql.indexOf('(') + 1, createSql.lastIndexOf(')'));
  const parts = [];
  let depth = 0, from = 0;
  for (let i = 0; i < body.length; i += 1) {
    const c = body[i];
    if (c === "'" || c === '"') { for (i += 1; i < body.length; i += 1) { if (body[i] === c) { if (body[i + 1] === c) { i += 1; continue; } break; } } continue; }
    if (c === '(') depth += 1;
    else if (c === ')') depth -= 1;
    else if (c === ',' && depth === 0) { parts.push(body.slice(from, i)); from = i + 1; }
  }
  parts.push(body.slice(from));
  return parts.map((part) => part.trim()).filter(Boolean);
}
function modelOf(db, name) {
  const table = storedName(db, name);
  if (!table) return null;
  const { sql } = db.prepare("SELECT sql FROM sqlite_schema WHERE type = 'table' AND name = ?").get(table);
  const extras = new Map();
  for (const part of partsOf(sql)) {
    const t = tokensOf(part);
    if (!t.length || (t[0].kind === 'word' && CONSTRAINT_WORDS.has(t[0].upper))) continue;
    const extra = { nocase: false, auto: false, replaceNull: false, default: null };
    for (let i = 1; i < t.length; i += 1) {
      const word = t[i].kind === 'word' ? t[i].upper : '';
      if (word === 'AUTOINCREMENT') extra.auto = true;
      else if (word === 'COLLATE' && t[i + 1] && same(t[i + 1].value, 'NOCASE')) extra.nocase = true;
      else if (word === 'CONFLICT' && t[i + 1] && same(t[i + 1].value, 'REPLACE')) extra.replaceNull = true;
      else if (word === 'DEFAULT') {
        let end = i + 1;
        if (t[end] && t[end].kind === 'punct' && t[end].value === '(') {
          for (let depth = 0; end < t.length; end += 1) { if (t[end].kind === 'punct' && t[end].value === '(') depth += 1; else if (t[end].kind === 'punct' && t[end].value === ')') { depth -= 1; if (depth === 0) break; } }
        } else if (t[end] && t[end].kind === 'punct' && (t[end].value === '-' || t[end].value === '+')) end += 1;
        extra.default = textOf(t.slice(i + 1, end + 1));
        i = end;
      }
    }
    extras.set(t[0].value.toLowerCase(), extra);
  }
  const info = db.prepare('SELECT name, type, "notnull" AS required, pk FROM pragma_table_xinfo(?) WHERE hidden = 0 ORDER BY cid').all(table);
  const triggers = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'trigger' AND tbl_name = ?").all(table).map((r) => r.name.toLowerCase());
  const columns = info.map((c) => {
    const extra = extras.get(c.name.toLowerCase()) || { nocase: false, auto: false, replaceNull: false, default: null };
    return { name: c.name, from: c.name, type: c.type, notNull: !!c.required || extra.auto, replaceNull: extra.replaceNull, default: extra.default, nocase: extra.nocase, auto: extra.auto, onUpdate: triggers.includes(`${table}__${c.name}__on_update`.toLowerCase()) };
  });
  const primary = info.filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk).map((c) => c.name);
  const indexes = db.prepare('SELECT name, "unique" AS isUnique, origin FROM pragma_index_list(?)').all(table).filter((i) => i.origin !== 'pk').map((i) => {
    const cols = db.prepare('SELECT name FROM pragma_index_info(?) ORDER BY seqno').all(i.name).map((r) => r.name);
    const prefix = (table + '__').toLowerCase();
    const own = i.origin === 'c' && i.name.toLowerCase().startsWith(prefix);
    return { name: own ? i.name.slice(prefix.length) : cols[0], unique: !!i.isUnique, columns: cols, stored: i.name, droppable: i.origin === 'c' };
  }).sort((a, b) => a.name.localeCompare(b.name));
  const sequence = hasSequences(db) ? db.prepare('SELECT seq FROM sqlite_sequence WHERE name = ?').get(table) : null;
  return { table, columns, primary, indexes, sequence: sequence ? Number(sequence.seq) : null };
}

// ---- what MySQL shows of a column
const displayType = (column) => (column.auto ? 'int(11)' : String(column.type).toLowerCase());
function displayDefault(column) {
  const d = column.default;
  if (d === null || d === undefined) return column.notNull ? null : 'NULL';
  if (d === NOW_LOCAL) return 'current_timestamp()';
  if (d === TODAY_LOCAL) return 'curdate()';
  if (/^\(.*\)$/s.test(d)) return null; // (MariaDB's implicit '' / 0: not a default of the table)
  return d;
}
function keysOf(model) {
  const key = new Map();
  const byName = (n) => model.columns.find((c) => same(c.name, n));
  let primary = model.primary;
  if (!primary.length) { const u = model.indexes.find((i) => i.unique && i.columns.every((n) => byName(n) && byName(n).notNull)); if (u) primary = u.columns; }
  primary.forEach((n) => key.set(n.toLowerCase(), 'PRI'));
  model.indexes.filter((i) => i.unique && i.columns.length === 1).forEach((i) => { if (!key.has(i.columns[0].toLowerCase())) key.set(i.columns[0].toLowerCase(), 'UNI'); });
  model.indexes.forEach((i) => { if (!key.has(i.columns[0].toLowerCase())) key.set(i.columns[0].toLowerCase(), 'MUL'); });
  return key;
}
const extraOf = (column) => (column.auto ? 'auto_increment' : column.onUpdate ? 'on update current_timestamp()' : '');
const collationOf = (column) => (isText(column.type) ? (column.nocase ? 'utf8mb4_general_ci' : 'utf8mb4_bin') : null);

// ---- information_schema: an in-memory part of the writing link, filled again whenever a statement asks it
const INFORMATION = {
  TABLES: ['TABLE_CATALOG', 'TABLE_SCHEMA', 'TABLE_NAME', 'TABLE_TYPE', 'ENGINE', 'TABLE_ROWS:INTEGER', 'AUTO_INCREMENT:INTEGER', 'TABLE_COLLATION', 'TABLE_COMMENT'],
  COLUMNS: ['TABLE_CATALOG', 'TABLE_SCHEMA', 'TABLE_NAME', 'COLUMN_NAME', 'ORDINAL_POSITION:INTEGER', 'COLUMN_DEFAULT', 'IS_NULLABLE', 'DATA_TYPE', 'CHARACTER_SET_NAME', 'COLLATION_NAME', 'COLUMN_TYPE', 'COLUMN_KEY', 'EXTRA', 'COLUMN_COMMENT'],
  STATISTICS: ['TABLE_CATALOG', 'TABLE_SCHEMA', 'TABLE_NAME', 'NON_UNIQUE:INTEGER', 'INDEX_SCHEMA', 'INDEX_NAME', 'SEQ_IN_INDEX:INTEGER', 'COLUMN_NAME', 'COLLATION', 'NULLABLE', 'INDEX_TYPE', 'COMMENT', 'INDEX_COMMENT']
};
function attach(db) {
  db.exec("ATTACH DATABASE ':memory:' AS information_schema");
  for (const [name, columns] of Object.entries(INFORMATION)) {
    const lines = columns.map((c) => { const [col, type] = c.split(':'); return type ? `${col} ${type}` : `${col} TEXT COLLATE NOCASE`; });
    db.exec(`CREATE TABLE information_schema.${name} (${lines.join(', ')})`);
  }
}
function refresh(db, schema) {
  const insert = {};
  for (const [name, columns] of Object.entries(INFORMATION)) {
    db.exec(`DELETE FROM information_schema.${name}`);
    insert[name] = db.prepare(`INSERT INTO information_schema.${name} VALUES (${columns.map(() => '?').join(', ')})`);
  }
  for (const table of tableNames(db)) {
    const model = modelOf(db, table);
    const auto = model.columns.some((c) => c.auto);
    insert.TABLES.run('def', schema, table, 'BASE TABLE', 'InnoDB', null, auto ? (model.sequence || 0) + 1 : null, 'utf8mb4_general_ci', '');
    const key = keysOf(model);
    model.columns.forEach((c, k) => insert.COLUMNS.run('def', schema, table, c.name, k + 1, displayDefault(c), c.notNull ? 'NO' : 'YES', displayType(c).replace(/\(.*$/, ''), collationOf(c) ? 'utf8mb4' : null, collationOf(c), displayType(c), key.get(c.name.toLowerCase()) || '', extraOf(c), ''));
    const nullable = (n) => { const c = model.columns.find((x) => same(x.name, n)); return c && !c.notNull ? 'YES' : ''; };
    model.primary.forEach((n, k) => insert.STATISTICS.run('def', schema, table, 0, schema, 'PRIMARY', k + 1, n, 'A', nullable(n), 'BTREE', '', ''));
    model.indexes.forEach((i) => i.columns.forEach((n, k) => insert.STATISTICS.run('def', schema, table, i.unique ? 0 : 1, schema, i.name, k + 1, n, 'A', nullable(n), 'BTREE', '', '')));
  }
}

// ---- SHOW, DESCRIBE
const like = (pattern) => (pattern === null ? () => true : ((re) => (text) => re.test(text))(new RegExp('^' + String(pattern).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$', 'is')));
function showColumns(p, db, full) {
  const name = p.name();
  const table = storedName(db, name);
  if ((p.take('FROM') || p.take('IN'))) p.name();
  let pattern = null;
  if (p.take('LIKE')) pattern = p.value(); else if (!p.finished && p.peek().kind !== 'punct') pattern = p.value(); // (DESCRIBE table column)
  p.end();
  if (!table) throw new Error(`Table '${name}' doesn't exist`);
  const model = modelOf(db, table);
  const key = keysOf(model);
  const fits = like(pattern);
  const rows = model.columns.filter((c) => fits(c.name)).map((c) => {
    const shown = displayDefault(c);
    const value = shown === 'NULL' ? null : shown && /^'.*'$/s.test(shown) ? shown.slice(1, -1).replace(/''/g, "'") : shown;
    const row = { Field: c.name, Type: displayType(c) };
    if (full) row.Collation = collationOf(c);
    Object.assign(row, { Null: c.notNull ? 'NO' : 'YES', Key: key.get(c.name.toLowerCase()) || '', Default: value, Extra: extraOf(c) });
    if (full) Object.assign(row, { Privileges: 'select,insert,update,references', Comment: '' });
    return row;
  });
  return [rows, fieldsOf(full ? ['Field', 'Type', 'Collation', 'Null', 'Key', 'Default', 'Extra', 'Privileges', 'Comment'] : ['Field', 'Type', 'Null', 'Key', 'Default', 'Extra'])];
}
function show(p, db, schema) {
  const full = p.take('FULL');
  if (p.take('TABLES')) {
    if (p.take('FROM') || p.take('IN')) p.name();
    let pattern = null;
    if (p.take('LIKE')) pattern = p.value();
    p.end();
    const label = `Tables_in_${schema}`;
    const rows = tableNames(db).filter(like(pattern)).map((name) => (full ? { [label]: name, Table_type: 'BASE TABLE' } : { [label]: name }));
    return [rows, fieldsOf(full ? [label, 'Table_type'] : [label])];
  }
  if (p.take('COLUMNS') || p.take('FIELDS')) { if (!p.take('FROM')) p.take('IN'); return showColumns(p, db, full); }
  throw notKnown(p.sql);
}

// ---- CREATE TABLE, CREATE INDEX
function keyColumns(p) {
  const columns = [];
  p.need('(');
  do {
    columns.push(p.name());
    if (p.punct('(')) { p.next(); p.need(')'); } // (a prefix length: the whole value is indexed here)
    if (!p.take('ASC')) p.take('DESC');
  } while (p.punct(','));
  p.need(')');
  return columns;
}
function indexOptions(p) {
  for (;;) {
    if (p.take('USING')) p.next();
    else if (p.take('COMMENT')) p.value();
    else if (p.take('KEY_BLOCK_SIZE')) { p.punct('='); p.next(); } else break;
  }
}
// an index's name: as said, else its first column's (with _2, _3, ... when that is taken), as MySQL names it
function indexNamed(indexes, said, columns) {
  if (said) return said;
  let name = columns[0];
  for (let n = 2; indexes.some((i) => same(i.name, name)) || same(name, 'PRIMARY'); n += 1) name = `${columns[0]}_${n}`;
  return name;
}
function indexOf(p, unique, indexes, ifNotExists) {
  const said = p.isPunct('(') || p.is('USING') ? null : p.name();
  if (p.take('USING')) p.next();
  const columns = keyColumns(p);
  indexOptions(p);
  return { name: indexNamed(indexes, said, columns), unique, columns, ifNotExists };
}
function tableOptions(p) {
  const options = {};
  while (!p.finished) {
    if (p.punct(',')) continue;
    p.take('DEFAULT');
    if (p.take('CHARACTER', 'SET') || p.take('CHARSET')) { p.punct('='); options.charset = String(p.value()).toLowerCase(); continue; }
    if (p.take('COLLATE')) { p.punct('='); options.collate = String(p.value()).toLowerCase(); continue; }
    if (p.take('AUTO_INCREMENT')) { p.punct('='); options.autoIncrement = Number(p.value()); continue; }
    const t = p.next();
    if (t.kind !== 'word' || !['ENGINE', 'COMMENT', 'ROW_FORMAT', 'KEY_BLOCK_SIZE', 'AVG_ROW_LENGTH', 'CHECKSUM', 'PACK_KEYS', 'STATS_PERSISTENT', 'MAX_ROWS', 'MIN_ROWS'].includes(t.upper)) throw notKnown(p.sql);
    p.punct('='); p.value();
  }
  return options;
}
const tableCiOf = (options) => (options.collate ? /_ci$/.test(options.collate) : options.charset ? options.charset !== 'binary' : true);
// the table's AUTO_INCREMENT column must be its whole primary key (SQLite's INTEGER PRIMARY KEY AUTOINCREMENT)
function checkAuto(model, sql) {
  const auto = model.columns.filter((c) => c.auto);
  if (auto.length > 1 || (auto.length && (model.primary.length !== 1 || !same(model.primary[0], auto[0].name)))) throw notKnown(sql);
  if (auto.length && !/^(TINYINT|SMALLINT|MEDIUMINT|INT|INTEGER|BIGINT)\b/.test(auto[0].type)) throw notKnown(sql);
}
function run_(db, statements) {
  db.exec('SAVEPOINT file_database_tables');
  try {
    statements.forEach((sql) => (typeof sql === 'function' ? sql() : db.exec(sql)));
    db.exec('RELEASE file_database_tables');
  } catch (error) {
    db.exec('ROLLBACK TO file_database_tables'); db.exec('RELEASE file_database_tables');
    throw error;
  }
}
function setSequence(db, table, value) {
  if (!hasSequences(db)) return;
  db.prepare('DELETE FROM sqlite_sequence WHERE name = ?').run(table);
  if (value !== null && value !== undefined) db.prepare('INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)').run(table, value);
}

function createTable(p, db) {
  const ifNotExists = p.take('IF', 'NOT', 'EXISTS');
  const name = p.name();
  if (storedName(db, name)) {
    if (ifNotExists) return done({ warningStatus: 1 });
    throw new Error(`Table '${name}' already exists`);
  }
  if (!p.isPunct('(')) throw notKnown(p.sql); // (CREATE TABLE ... LIKE / ... SELECT)
  p.need('(');
  const model = { columns: [], primary: [], indexes: [] };
  const primaryOnce = (columns) => { if (model.primary.length) throw new Error('Multiple primary key defined'); model.primary = columns; };
  do {
    if (p.take('CONSTRAINT') && !p.is('PRIMARY') && !p.is('UNIQUE')) p.name();
    if (p.take('PRIMARY', 'KEY')) { if (p.take('USING')) p.next(); primaryOnce(keyColumns(p)); indexOptions(p); } else if (p.take('UNIQUE')) { if (!p.take('KEY')) p.take('INDEX'); model.indexes.push(indexOf(p, true, model.indexes)); } else if (p.take('KEY') || p.take('INDEX')) model.indexes.push(indexOf(p, false, model.indexes));
    else if ((['FOREIGN', 'FULLTEXT', 'SPATIAL', 'CHECK'].some((w) => p.is(w)) || p.is('PERIOD', 'FOR'))) throw notKnown(p.sql);
    else { const columnName = p.name(); model.columns.push(columnOf(p, columnName)); }
  } while (p.punct(','));
  p.need(')');
  const options = tableOptions(p);
  p.end();
  const columns = model.columns;
  columns.forEach((c) => { if (c.primary) primaryOnce([c.name]); });
  for (const n of model.primary) { const c = columns.find((x) => same(x.name, n)); if (!c) throw new Error(`Key column '${n}' doesn't exist in table`); c.primary = true; }
  columns.forEach((c) => { if (c.unique) model.indexes.push({ name: indexNamed(model.indexes, null, [c.name]), unique: true, columns: [c.name] }); });
  model.indexes.forEach((i) => { i.columns = i.columns.map((n) => { const c = columns.find((x) => same(x.name, n)); if (!c) throw new Error(`Key column '${n}' doesn't exist in table`); return c.name; }); });
  model.primary = model.primary.map((n) => columns.find((x) => same(x.name, n)).name);
  let seenTimestamp = false;
  for (const c of columns) { settle(c, !seenTimestamp, tableCiOf(options)); if (isTimestamp(c)) seenTimestamp = true; }
  checkAuto(model, p.sql);
  run_(db, [...buildSql(name, model), () => { if (options.autoIncrement > 1 && columns.some((c) => c.auto)) setSequence(db, name, options.autoIncrement - 1); }]);
  return done();
}

function createIndex(p, db, unique) {
  const ifNotExists = p.take('IF', 'NOT', 'EXISTS');
  const said = p.name();
  if (p.take('USING')) p.next();
  if (!p.take('ON')) throw notKnown(p.sql);
  const tableName = p.name();
  const columns = keyColumns(p);
  indexOptions(p);
  p.end();
  const model = modelOf(db, tableName);
  if (!model) throw new Error(`Table '${tableName}' doesn't exist`);
  if (same(said, 'PRIMARY') || model.indexes.some((i) => same(i.name, said))) {
    if (ifNotExists) return done({ warningStatus: 1 });
    throw new Error(`Duplicate key name '${said}'`);
  }
  const named = columns.map((n) => { const c = model.columns.find((x) => same(x.name, n)); if (!c) throw new Error(`Key column '${n}' doesn't exist in table`); return c.name; });
  run_(db, [indexSql(model.table, { name: said, unique, columns: named })]);
  return done();
}

// ---- ALTER TABLE
function positionOf(p) {
  if (p.take('FIRST')) return { first: true };
  if (p.take('AFTER')) return { after: p.name() };
  return null;
}
// puts the column where it was asked (or at the end, or at index `at`)
function place(columns, column, where, sql, at) {
  if (where && where.first) { columns.splice(0, 0, column); return; }
  if (where && where.after) {
    const k = columns.findIndex((c) => same(c.name, where.after));
    if (k < 0) throw new Error(`Unknown column '${where.after}' in '${sql.replace(/\s+/g, ' ').trim().slice(0, 60)}'`);
    columns.splice(k + 1, 0, column);
    return;
  }
  if (at !== undefined) columns.splice(at, 0, column); else columns.push(column);
}
const firstTimestampAt = (columns, column) => !columns.slice(0, columns.indexOf(column)).some(isTimestamp);
const constantDefault = (value) => value !== NOW_LOCAL && value !== TODAY_LOCAL;

function rebuild(db, table, before, plan) {
  const temp = `${table}__rebuild`;
  db.exec(`DROP TABLE IF EXISTS ${q(temp)}`);
  db.exec(tableSql(temp, plan));
  const kept = plan.columns.filter((c) => c.from);
  const source = (c) => (c.notNull && c.default !== null && c.default !== 'NULL' ? `COALESCE(${q(c.from)}, ${c.default})` : q(c.from));
  if (kept.length) db.exec(`INSERT INTO ${q(temp)} (${kept.map((c) => q(c.name)).join(', ')}) SELECT ${kept.map(source).join(', ')} FROM ${q(table)}`);
  db.exec(`DROP TABLE ${q(table)}`);
  db.exec(`ALTER TABLE ${q(temp)} RENAME TO ${q(table)}`);
  const auto = plan.columns.find((c) => c.auto);
  let seq = null;
  if (auto) {
    const top = Number(db.prepare(`SELECT COALESCE(MAX(${q(auto.name)}), 0) AS top FROM ${q(table)}`).get().top);
    seq = Math.max(before.sequence || 0, top);
  }
  setSequence(db, table, seq);
  plan.indexes.forEach((index) => db.exec(indexSql(table, index)));
  triggerSql(table, plan.columns).forEach((sql) => db.exec(sql));
}

function alterTable(p, db) {
  p.take('ONLINE'); p.take('IGNORE');
  if (!p.take('TABLE')) throw notKnown(p.sql);
  const name = p.name();
  const before = modelOf(db, name);
  if (!before) throw new Error(`Table '${name}' doesn't exist`);
  const table = before.table;
  const plan = { columns: before.columns.map((c) => ({ ...c })), primary: [...before.primary], indexes: before.indexes.map((i) => ({ ...i, columns: [...i.columns] })) };
  const steps = [];
  let rebuildIt = false, added = false, warnings = 0;
  const find = (n) => plan.columns.find((c) => same(c.name, n));
  const addIndex = (index) => {
    if (same(index.name, 'PRIMARY') || plan.indexes.some((i) => same(i.name, index.name))) {
      if (index.ifNotExists) { warnings += 1; return; }
      throw new Error(`Duplicate key name '${index.name}'`);
    }
    index.columns = index.columns.map((n) => { const c = find(n); if (!c) throw new Error(`Key column '${n}' doesn't exist in table`); return c.name; });
    plan.indexes.push(index);
    steps.push(indexSql(table, index));
  };
  const setPrimary = (columns) => {
    if (plan.primary.length) throw new Error('Multiple primary key defined');
    plan.primary = columns.map((n) => { const c = find(n); if (!c) throw new Error(`Key column '${n}' doesn't exist in table`); c.notNull = true; c.primary = true; return c.name; });
    rebuildIt = true;
  };
  do {
    if (p.take('ADD')) {
      if (p.take('CONSTRAINT') && !p.is('PRIMARY') && !p.is('UNIQUE')) p.name();
      if (p.take('PRIMARY', 'KEY')) { if (p.take('USING')) p.next(); setPrimary(keyColumns(p)); indexOptions(p); } else if (p.is('UNIQUE') || p.is('KEY') || p.is('INDEX')) {
        const unique = p.take('UNIQUE');
        if (!p.take('KEY')) p.take('INDEX');
        const ifNotExists = p.take('IF', 'NOT', 'EXISTS');
        addIndex(indexOf(p, unique, plan.indexes, ifNotExists));
      } else if (['FOREIGN', 'FULLTEXT', 'SPATIAL', 'CHECK', 'PARTITION'].some((w) => p.is(w)) || p.is('PERIOD', 'FOR') || p.isPunct('(')) throw notKnown(p.sql);
      else {
        p.take('COLUMN');
        const ifNotExists = p.take('IF', 'NOT', 'EXISTS');
        if (p.isPunct('(')) throw notKnown(p.sql);
        const columnName = p.name();
        const column = columnOf(p, columnName);
        const where = positionOf(p);
        if (find(columnName)) {
          if (ifNotExists) { warnings += 1; continue; }
          throw new Error(`Duplicate column name '${columnName}'`);
        }
        column.from = null;
        place(plan.columns, column, where, p.sql);
        settle(column, firstTimestampAt(plan.columns, column), true);
        added = true;
        if (column.primary || column.auto) setPrimary([column.name]);
        if (where || column.onUpdate || !constantDefault(column.default)) rebuildIt = true;
        else steps.push(`ALTER TABLE ${q(table)} ADD COLUMN ${columnSql(column)}`);
        if (column.unique) addIndex({ name: indexNamed(plan.indexes, null, [column.name]), unique: true, columns: [column.name] });
      }
    } else if (p.is('MODIFY') || p.is('CHANGE')) {
      const change = p.take('CHANGE');
      if (!change) p.take('MODIFY');
      p.take('COLUMN');
      const ifExists = p.take('IF', 'EXISTS');
      const oldName = change ? p.name() : null;
      const columnName = p.name();
      const column = columnOf(p, columnName);
      const where = positionOf(p);
      const old = find(change ? oldName : columnName);
      if (!old) {
        if (ifExists) { warnings += 1; continue; }
        throw new Error(`Unknown column '${change ? oldName : columnName}' in '${table}'`);
      }
      if (change && !same(old.name, columnName) && find(columnName)) throw new Error(`Duplicate column name '${columnName}'`);
      const at = plan.columns.indexOf(old);
      plan.columns.splice(at, 1);
      place(plan.columns, column, where, p.sql, at);
      if (plan.primary.some((n) => same(n, old.name))) column.primary = true;
      settle(column, firstTimestampAt(plan.columns, column), true);
      column.from = old.from;
      if (old.name !== column.name) {
        plan.primary = plan.primary.map((n) => (same(n, old.name) ? column.name : n));
        plan.indexes.forEach((i) => { i.columns = i.columns.map((n) => (same(n, old.name) ? column.name : n)); });
      }
      if (column.auto && !column.primary && !plan.primary.length) setPrimary([column.name]);
      if (where || old.name !== column.name || columnSql(old) !== columnSql(column) || old.onUpdate !== column.onUpdate || old.auto !== column.auto) rebuildIt = true;
      if (column.unique) addIndex({ name: indexNamed(plan.indexes, null, [column.name]), unique: true, columns: [column.name] });
    } else if (p.take('DROP')) {
      if (p.take('PRIMARY', 'KEY')) {
        if (!plan.primary.length) throw new Error("Can't DROP 'PRIMARY'; check that column/key exists");
        plan.primary = []; rebuildIt = true;
      } else if (p.take('INDEX') || p.take('KEY')) {
        const ifExists = p.take('IF', 'EXISTS');
        const indexName = p.name();
        const k = plan.indexes.findIndex((i) => same(i.name, indexName));
        if (k < 0) { if (ifExists) { warnings += 1; continue; } throw new Error(`Can't DROP '${indexName}'; check that column/key exists`); }
        const [gone] = plan.indexes.splice(k, 1);
        if (gone.droppable) steps.push(`DROP INDEX ${q(gone.stored)}`); else rebuildIt = true;
      } else if (['FOREIGN', 'CONSTRAINT', 'CHECK', 'PARTITION'].some((w) => p.is(w))) throw notKnown(p.sql);
      else {
        p.take('COLUMN');
        const ifExists = p.take('IF', 'EXISTS');
        const columnName = p.name();
        const old = find(columnName);
        if (!old) { if (ifExists) { warnings += 1; continue; } throw new Error(`Can't DROP '${columnName}'; check that column/key exists`); }
        plan.columns.splice(plan.columns.indexOf(old), 1);
        plan.primary = plan.primary.filter((n) => !same(n, old.name));
        plan.indexes.forEach((i) => { i.columns = i.columns.filter((n) => !same(n, old.name)); });
        plan.indexes = plan.indexes.filter((i) => i.columns.length);
        rebuildIt = true;
      }
    } else throw notKnown(p.sql);
  } while (p.punct(','));
  p.end();
  if (!plan.columns.length) throw new Error("You can't delete all columns with ALTER TABLE; use DROP TABLE instead");
  checkAuto(plan, p.sql);
  if (rebuildIt) run_(db, [() => rebuild(db, table, before, plan)]);
  else if (steps.length) {
    // (a column added: the ON UPDATE triggers name every other column, so they are made again)
    const triggers = added && plan.columns.some((c) => c.onUpdate) ? [...plan.columns.filter((c) => c.onUpdate).map((c) => `DROP TRIGGER IF EXISTS ${q(table + '__' + c.name + '__on_update')}`), ...triggerSql(table, plan.columns)] : [];
    run_(db, [...steps, ...triggers]);
  }
  return done({ warningStatus: warnings });
}

// ---- DROP, TRUNCATE, OPTIMIZE
function drop(p, db) {
  if (p.take('INDEX')) {
    const indexName = p.name();
    if (!p.take('ON')) throw notKnown(p.sql);
    const model = modelOf(db, p.name());
    p.end();
    if (!model) throw new Error(`Table '${indexName}' doesn't exist`);
    const index = model.indexes.find((i) => same(i.name, indexName));
    if (!index) throw new Error(`Can't DROP '${indexName}'; check that column/key exists`);
    if (!index.droppable) throw notKnown(p.sql);
    run_(db, [`DROP INDEX ${q(index.stored)}`]);
    return done();
  }
  if (p.take('TABLE') || p.take('TABLES')) {
    const ifExists = p.take('IF', 'EXISTS');
    const names = [];
    do names.push(p.name()); while (p.punct(','));
    p.take('RESTRICT'); p.take('CASCADE');
    p.end();
    const missing = names.filter((n) => !storedName(db, n));
    if (missing.length && !ifExists) throw new Error(`Unknown table '${missing.join("','")}'`);
    run_(db, names.map((n) => storedName(db, n)).filter(Boolean).map((n) => `DROP TABLE ${q(n)}`));
    return done({ warningStatus: missing.length });
  }
  throw notKnown(p.sql);
}
function truncate(p, db) {
  p.take('TABLE');
  const name = p.name();
  p.end();
  const table = storedName(db, name);
  if (!table) throw new Error(`Table '${name}' doesn't exist`);
  run_(db, [`DELETE FROM ${q(table)}`, () => setSequence(db, table, null)]);
  return done();
}
// OPTIMIZE / ANALYZE TABLE: nothing to do for a file this small; MySQL's answer, a row per table
function upkeep(p, db, op) {
  p.take('NO_WRITE_TO_BINLOG'); p.take('LOCAL');
  if (!p.take('TABLE')) p.take('TABLES');
  const names = [];
  do names.push(p.name()); while (p.punct(','));
  p.end();
  const rows = names.map((n) => ({ Table: n, Op: op, Msg_type: storedName(db, n) ? 'status' : 'Error', Msg_text: storedName(db, n) ? 'OK' : `Table '${n}' doesn't exist` }));
  return [rows, fieldsOf(['Table', 'Op', 'Msg_type', 'Msg_text'])];
}

// CHECKSUM TABLE: on MySQL a number that changes when a table's rows change (scripts/local-database.js asks it once a
// minute to see whether the backup must be written again). Here a count per table, raised when the table changed since
// the last question, so asking costs nothing while nothing changes (no reading of the rows):
// - changes made on this link: a session per table (SQLite's own record of the rows changed; a change rolled back or
//   one that leaves the same values is not counted);
// - changes from another program or thread writing the file: PRAGMA data_version; a change of layout: schema_version;
// - a table without a primary key (a session cannot follow it): any change on this link (total_changes()).
function checksum(p, side) {
  if (!p.take('TABLE')) p.take('TABLES');
  const names = [];
  do names.push(p.name()); while (p.punct(','));
  if (!p.take('QUICK')) p.take('EXTENDED');
  p.end();
  const { db } = side;
  const seen = side.checksums || (side.checksums = { tables: new Map(), version: null, schema: null, changes: null });
  const version = db.prepare('PRAGMA data_version').get().data_version;
  const schema = db.prepare('PRAGMA schema_version').get().schema_version;
  const changes = db.prepare('SELECT total_changes() AS n').get().n;
  const outside = seen.version !== null && version !== seen.version;
  const relaid = seen.schema !== null && schema !== seen.schema;
  const anyHere = seen.changes !== null && changes !== seen.changes;
  Object.assign(seen, { version, schema, changes });
  const rows = names.map((name) => {
    const stored = storedName(db, name);
    const label = `${side.schema}.${name}`;
    if (!stored) return { Table: label, Checksum: null };
    let t = seen.tables.get(stored.toLowerCase());
    if (t && (relaid || t.stored !== stored)) { if (t.session) t.session.close(); t.session = null; t.count += 1; t.stored = stored; }
    if (!t) seen.tables.set(stored.toLowerCase(), (t = { stored, count: 0, session: null }));
    else if (outside) t.count += 1;
    else if (t.session) { if (t.session.patchset().length) { t.session.close(); t.session = null; t.count += 1; } }
    else if (anyHere && !relaid) t.count += 1;
    if (!t.session && db.prepare('SELECT 1 FROM pragma_table_info(?) WHERE pk > 0').get(stored)) t.session = db.createSession({ table: stored });
    return { Table: label, Checksum: t.count };
  });
  return [rows, fieldsOf(['Table', 'Checksum'])];
}

// the values for a statement's ? places, written into it (SQLite takes no values in a table command)
function inline(sql, params) {
  if (!params.length) return sql;
  let out = '', next = 0;
  for (let i = 0; i < sql.length; i += 1) {
    const c = sql[i];
    if (c === "'" || c === '"') {
      let j = i + 1;
      for (; j < sql.length; j += 1) { if (sql[j] === c) { if (sql[j + 1] === c) { j += 1; continue; } break; } }
      out += sql.slice(i, j + 1); i = j; continue;
    }
    if (c !== '?') { out += c; continue; }
    const value = params[next++];
    out += value === null || value === undefined ? 'NULL' : typeof value === 'number' || typeof value === 'bigint' ? String(value) : value instanceof Uint8Array ? `X'${Buffer.from(value).toString('hex')}'` : quote(value);
  }
  return out;
}

// One table command (or SHOW / DESCRIBE / USE / SET), MySQL's way. side: the writing link { db, schema }.
// own: the statement came on the connection whose transaction is open - MySQL ends that transaction first (COMMIT).
const LAYOUT = /^\s*(CREATE|ALTER|DROP|TRUNCATE|RENAME|SHOW|DESCRIBE|DESC|USE|SET|OPTIMIZE|ANALYZE|CHECKSUM)\b/i;
const ABOUT_TABLES = /\binformation_schema\b/i;
function run(side, sql, params, options = {}) {
  const p = parserOf(inline(sql, params));
  const { db } = side;
  if (p.take('SHOW')) return show(p, db, side.schema);
  if (p.take('DESCRIBE') || p.take('DESC')) return showColumns(p, db, false);
  if (p.take('USE')) { p.name(); p.end(); return done(); }
  if (p.take('SET')) {
    // the connection's settings (SET NAMES utf8mb4, SET SESSION sql_mode = ..., SET FOREIGN_KEY_CHECKS = 0): none here.
    // A user variable (SET @x) or a change to how transactions work is not known.
    if ((p.isPunct('@') && !p.isPunct('@', 1)) || p.is('AUTOCOMMIT') || p.is('TRANSACTION') || p.is('SESSION', 'TRANSACTION') || p.is('GLOBAL')) throw notKnown(sql);
    return done();
  }
  if (p.take('OPTIMIZE')) return upkeep(p, db, 'optimize');
  if (p.take('ANALYZE')) return upkeep(p, db, 'analyze');
  if (p.take('CHECKSUM')) return checksum(p, side);
  if (options.own && db.isTransaction) db.exec('COMMIT');
  if (p.take('CREATE')) {
    if (p.take('DATABASE') || p.take('SCHEMA')) return done({ warningStatus: 1 });
    if (p.take('UNIQUE')) { if (!p.take('INDEX')) throw notKnown(sql); return createIndex(p, db, true); }
    if (p.take('INDEX')) return createIndex(p, db, false);
    if (p.take('TABLE')) return createTable(p, db);
    throw notKnown(sql);
  }
  if (p.is('ALTER')) { p.take('ALTER'); return alterTable(p, db); }
  if (p.take('DROP')) return drop(p, db);
  if (p.take('TRUNCATE')) return truncate(p, db);
  throw notKnown(sql);
}

module.exports = { LAYOUT, ABOUT_TABLES, run, attach, refresh, modelOf, buildSql, columnSql, triggerSql, indexSql, implicitOf, NOW_LOCAL, TODAY_LOCAL };
