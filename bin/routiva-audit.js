#!/usr/bin/env node
// Vérifie la version de Node avant de charger le reste (sinon l'erreur serait illisible).
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 18 || (major === 18 && minor < 17)) {
  process.stderr.write(`routiva-audit: Node.js 18.17 or newer is required (you have ${process.versions.node}). Download it from https://nodejs.org\n`);
  process.exit(1);
}

const { run } = await import('../src/cli.js');
run(process.argv.slice(2)).then(
  (code) => process.exit(code || 0),
  (err) => {
    const hint = err.code && String(err.code).startsWith('ERR_PARSE_ARGS') ? '\nRun with --help to see the options.' : '';
    process.stderr.write(`routiva-audit: ${err.message}${hint}\n`);
    process.exit(1);
  },
);
