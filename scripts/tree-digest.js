'use strict';
/* What a folder holds, as one line and as a list: release-check.js writes the line into its report, and predeploy.js asks
   whether the folder about to be uploaded still has it. One function, so that the two cannot count differently. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const sha = buf => crypto.createHash('sha256').update(buf).digest('hex');
/* Content-addressed over the whole directory: every path and every file's own
   digest, sorted, hashed together. Two deployments compare by one line.
   → { root, files, list: [[path, sha256]], links: [path] }, or null with no folder. A link is listed apart: what it
   points at is not in the folder, and may not be what is uploaded. */
function treeDigest(dir) {
  if (!fs.existsSync(dir)) return null;
  const list = [], links = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = path.join(d, e.name), rel = path.relative(dir, p).split(path.sep).join('/');
      if (e.isDirectory()) walk(p);
      else { if (e.isSymbolicLink()) links.push(rel); list.push([rel, sha(fs.readFileSync(p))]); }
    }
  })(dir);
  return { root: sha(list.map(([p, h]) => p + ':' + h).join('\n')).slice(0, 16), files: list.length, list, links };
}

module.exports = { treeDigest };
