#!/usr/bin/env node
import { run } from '../src/cli.js';

run(process.argv.slice(2)).then(
  (code) => process.exit(code || 0),
  (err) => {
    process.stderr.write(`routiva-audit : ${err.message}\n`);
    process.exit(1);
  },
);
