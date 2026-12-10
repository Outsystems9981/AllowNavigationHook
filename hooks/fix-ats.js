const fs = require('fs');
const path = require('path');

// Sets NSAppTransportSecurity arbitrary-load flags to false in the iOS app Info.plist.
// Registered on after_prepare AND before_compile, so it also wins if something rewrites
// Info.plist between prepare and the Xcode build.
const KEYS = ['NSAllowsArbitraryLoads', 'NSAllowsArbitraryLoadsInWebContent', 'NSAllowsArbitraryLoadsForMedia'];
const SKIP = new Set(['www', 'CordovaLib', 'Pods', 'build', 'cordova', 'node_modules', 'platform_www']);

function findPlists(dir, depth) {
  let out = [];
  if (depth < 0 || !fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    let st;
    try { st = fs.statSync(full); } catch (e) { continue; }
    if (st.isDirectory()) {
      if (SKIP.has(name) || name.endsWith('.xcodeproj') || name.endsWith('.xcworkspace') ||
          name.endsWith('.xcassets') || name.endsWith('.bundle') || name.endsWith('.framework')) continue;
      out = out.concat(findPlists(full, depth - 1));
    } else if (/-Info\.plist$/.test(name) || name === 'Info.plist') {
      out.push(full);
    }
  }
  return out;
}

module.exports = function (context) {
  const hook = context.hook || 'hook';
  const platforms = (context.opts && context.opts.platforms) || [];
  if (platforms.length && !platforms.includes('ios')) return;

  const iosDir = path.join(context.opts.projectRoot, 'platforms', 'ios');
  if (!fs.existsSync(iosDir)) {
    console.warn('[fix-ats][' + hook + '] platforms/ios not found');
    return;
  }

  // Only app plists that actually contain an ATS dictionary
  const files = findPlists(iosDir, 2).filter(f => {
    const head = fs.readFileSync(f).slice(0, 6).toString();
    if (head === 'bplist') {
      console.warn('[fix-ats][' + hook + '] binary plist, cannot edit as text:', f);
      return false;
    }
    return fs.readFileSync(f, 'utf8').includes('NSAppTransportSecurity');
  });

  if (!files.length) {
    console.warn('[fix-ats][' + hook + '] no Info.plist with NSAppTransportSecurity found under', iosDir);
    return;
  }

  for (const file of files) {
    const before = fs.readFileSync(file, 'utf8');
    let after = before;
    const changed = [];
    for (const k of KEYS) {
      const re = new RegExp('(<key>' + k + '</key>\\s*)<true\\s*/>', 'g');
      if (re.test(after)) {
        after = after.replace(re, '$1<false/>');
        changed.push(k);
      }
    }
    if (changed.length) fs.writeFileSync(file, after);

    const ats = (after.match(/<key>NSAppTransportSecurity<\/key>\s*<dict>[\s\S]*?<\/dict>/) || [''])[0]
      .replace(/\s+/g, ' ');
    console.log('[fix-ats][' + hook + '] file:', file);
    console.log('[fix-ats][' + hook + '] set to false:', changed.length ? changed : 'nothing (already false)');
    console.log('[fix-ats][' + hook + '] ATS now:', ats);
    if (/NSExceptionAllowsInsecureHTTPLoads<\/key>\s*<true\s*\/>/.test(after)) {
      console.warn('[fix-ats][' + hook + '] WARNING: NSExceptionDomains still allows insecure HTTP for some domains');
    }
  }
};
