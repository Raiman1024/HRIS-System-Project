/*
Makes the database file and its tables from sql/schema.sql, or brings an existing one up to date. The server does the same
on every start, so this is only needed to set up a database without starting the server.
Usage:
  npm run init-db         (the database file: data/hr.sqlite, or the file .env DB_FILE names)

The database is a file in the folder (2026-12-03): XAMPP's MySQL is not used. schema.sql only adds what is missing; it
never empties a table.
*/

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { databaseSettings, databaseName, openConnection } = require('../database');

(async () => {
  const settings = databaseSettings();

  try {
    console.log(`Opening ${databaseName(settings)} ...`);
    const connection = await openConnection(settings);

    const schemaPath = path.join(__dirname, '..', 'sql', 'schema.sql');
    if (!fs.existsSync(schemaPath)) {
      console.error('schema.sql not found at', schemaPath);
      process.exit(1);
    }

    const sql = fs.readFileSync(schemaPath, 'utf8');
    console.log('Executing schema.sql (this may take a moment)...');
    await connection.query(sql);

    console.log('Schema executed successfully. Checking tables...');
    const [rows] = await connection.query(`SHOW TABLES`);
    console.log('Tables:', rows.map(r => Object.values(r)[0]).join(', '));

    await connection.end();
    console.log('Initialization complete.');
  } catch (err) {
    console.error('Error initializing DB:', err.message);
    process.exit(1);
  }
})();
