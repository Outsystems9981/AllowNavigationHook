const fs = require('fs');
const path = require('path');

// Sets NSAppTransportSecurity arbitrary-load flags to false in the iOS Info.plist
module.exports = function (context) {
  const platforms = (context.opts && context.opts.platforms) || [];
  if (platforms.length && !platforms.includes('ios')) return;

  const iosDir = path.join(context.opts.projectRoot, 'platforms', 'ios');
  if (!fs.existsSync(iosDir)) return;

  let plistFile = null;
  for (const d of fs.readdirSync(iosDir)) {
    const dir = path.join(iosDir, d);
    if (d === 'www' || d === 'CordovaLib' || !fs.statSync(dir).isDirectory()) continue;
    const f = fs.readdirSync(dir).find(n => n.endsWith('-Info.plist'));
    if (f) { plistFile = path.join(dir, f); break; }
  }
  if (!plistFile) {
    console.warn('[fix-ats] iOS Info.plist not found');
    return;
  }

  const before = fs.readFileSync(plistFile, 'utf8');
  const keys = ['NSAllowsArbitraryLoads', 'NSAllowsArbitraryLoadsInWebContent', 'NSAllowsArbitraryLoadsForMedia'];

  let after = before;
  const changed = [];
  for (const k of keys) {
    const re = new RegExp('(<key>' + k + '</key>\\s*)<true\\s*/>', 'g');
    if (re.test(after)) {
      after = after.replace(re, '$1<false/>');
      changed.push(k);
    }
  }

  console.log('[fix-ats] file:', plistFile);
  console.log('[fix-ats] set to false:', changed.length ? changed : 'nothing (already secure)');

  if (/NSExceptionAllowsInsecureHTTPLoads<\/key>\s*<true\s*\/>/.test(after)) {
    console.warn('[fix-ats] WARNING: NSExceptionDomains still allows insecure HTTP for some domains');
  }

  if (changed.length) fs.writeFileSync(plistFile, after);
};
