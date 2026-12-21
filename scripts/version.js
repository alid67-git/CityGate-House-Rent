// Single version source for the app and both mobile builds.
const version = require('../package.json').version;
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  console.error('package.json version must be X.Y.Z, got ' + version);
  process.exit(1);
}
const [major, minor, patch] = version.split('.').map(Number);
const code = major * 10000 + minor * 100 + patch;
const field = process.argv[2] || 'version';
if (field === 'code') process.stdout.write(String(code));
else if (field === 'tag') process.stdout.write('v' + version);
else process.stdout.write(version);
