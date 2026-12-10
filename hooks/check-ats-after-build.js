const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');

// READ-ONLY check that runs after the Xcode build/export (after_compile).
// It never changes anything: it only logs NSAppTransportSecurity from the built
// .xcarchive and the exported .ipa, i.e. the app as it is BEFORE any MABS
// post-processing such as AppShield. Errors are logged, never thrown.
function readAts(plistFile) {
  if (process.platform === 'darwin') {
    try {
      return execSync('/usr/libexec/PlistBuddy -c "Print :NSAppTransportSecurity" "' + plistFile + '"',
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).replace(/\s+/g, ' ').trim();
    } catch (e) {
      return 'no NSAppTransportSecurity key';
    }
  }
  const xml = fs.readFileSync(plistFile, 'utf8');
  const m = xml.match(/<key>NSAppTransportSecurity<\/key>\s*<dict>[\s\S]*?<\/dict>/);
  return m ? m[0].replace(/\s+/g, ' ') : 'no NSAppTransportSecurity key';
}

function verdict(ats) {
  const m = ats.match(/NSAllowsArbitraryLoads(?:<\/key>)?\s*=?\s*<?(true|false)/);
  return m ? 'NSAllowsArbitraryLoads = ' + m[1] : 'NSAllowsArbitraryLoads not set (ATS on)';
}

function list(dir) {
  try { return fs.readdirSync(dir); } catch (e) { return []; }
}

module.exports = function (context) {
  const tag = '[check-ats][after_compile]';
  try {
    const platforms = (context.opts && context.opts.platforms) || [];
    if (platforms.length && !platforms.includes('ios')) return;
    const iosDir = path.join(context.opts.projectRoot, 'platforms', 'ios');
    let found = 0;

    // 1. Archive built by xcodebuild: platforms/ios/<App>.xcarchive
    for (const a of list(iosDir).filter(n => n.endsWith('.xcarchive'))) {
      const appsDir = path.join(iosDir, a, 'Products', 'Applications');
      for (const app of list(appsDir).filter(n => n.endsWith('.app'))) {
        const plist = path.join(appsDir, app, 'Info.plist');
        if (!fs.existsSync(plist)) continue;
        const ats = readAts(plist);
        console.log(tag, 'ARCHIVE', a + '/.../' + app + ':', verdict(ats));
        console.log(tag, 'ARCHIVE ATS:', ats);
        found++;
      }
    }

    // 2. IPA exported by xcodebuild -exportArchive: platforms/ios/build/<config>-iphoneos/*.ipa
    const buildDir = path.join(iosDir, 'build');
    for (const sub of list(buildDir)) {
      const dir = path.join(buildDir, sub);
      for (const ipa of list(dir).filter(n => n.endsWith('.ipa'))) {
        const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'check-ats-'));
        try {
          execSync('unzip -o -q "' + path.join(dir, ipa) + '" "Payload/*.app/Info.plist" -d "' + tmp + '"',
            { stdio: 'ignore' });
          const payload = path.join(tmp, 'Payload');
          for (const app of list(payload).filter(n => n.endsWith('.app'))) {
            const ats = readAts(path.join(payload, app, 'Info.plist'));
            console.log(tag, 'IPA', sub + '/' + ipa + ':', verdict(ats));
            console.log(tag, 'IPA ATS:', ats);
            found++;
          }
        } catch (e) {
          console.warn(tag, 'could not read', ipa + ':', e.message);
        } finally {
          fs.rmSync(tmp, { recursive: true, force: true });
        }
      }
    }

    if (!found) console.warn(tag, 'no built .xcarchive or .ipa found under', iosDir);
  } catch (e) {
    console.warn(tag, 'check skipped:', e.message);
  }
};
