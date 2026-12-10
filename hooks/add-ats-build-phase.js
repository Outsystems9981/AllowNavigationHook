const fs = require('fs');
const path = require('path');

// Adds a "Run Script" build phase to the iOS app target. It runs inside the Xcode build,
// after Info.plist is processed and before code signing, and sets the ATS arbitrary-load
// flags to false in the FINAL Info.plist of the built app. This wins even if something
// rewrites the source Info.plist after the Cordova hooks have run.
const PHASE_NAME = 'Fix ATS (restrict-navigation)';

const SCRIPT = [
  'PLIST="${TARGET_BUILD_DIR}/${INFOPLIST_PATH}"',
  'echo "[fix-ats-xcode] plist: $PLIST"',
  'for KEY in NSAllowsArbitraryLoads NSAllowsArbitraryLoadsInWebContent NSAllowsArbitraryLoadsForMedia; do',
  '  if /usr/libexec/PlistBuddy -c "Print :NSAppTransportSecurity:$KEY" "$PLIST" >/dev/null 2>&1; then',
  '    /usr/libexec/PlistBuddy -c "Set :NSAppTransportSecurity:$KEY false" "$PLIST"',
  '    echo "[fix-ats-xcode] $KEY set to false"',
  '  fi',
  'done',
  '/usr/libexec/PlistBuddy -c "Print :NSAppTransportSecurity" "$PLIST" || echo "[fix-ats-xcode] no NSAppTransportSecurity key"'
].join('\\n');

function loadXcode(projectRoot) {
  const roots = [
    projectRoot,
    path.join(projectRoot, 'node_modules', 'cordova-ios'),
    path.join(projectRoot, 'platforms', 'ios', 'cordova')
  ];
  try { return require('xcode'); } catch (e) { /* try project paths */ }
  for (const r of roots) {
    try { return require(require.resolve('xcode', { paths: [r] })); } catch (e) { /* next */ }
  }
  return null;
}

module.exports = function (context) {
  const platforms = (context.opts && context.opts.platforms) || [];
  if (platforms.length && !platforms.includes('ios')) return;

  const projectRoot = context.opts.projectRoot;
  const iosDir = path.join(projectRoot, 'platforms', 'ios');
  if (!fs.existsSync(iosDir)) return;

  const xcodeproj = fs.readdirSync(iosDir).find(n => n.endsWith('.xcodeproj'));
  if (!xcodeproj) {
    console.warn('[fix-ats-phase] .xcodeproj not found in', iosDir);
    return;
  }
  const pbxPath = path.join(iosDir, xcodeproj, 'project.pbxproj');

  const xcode = loadXcode(projectRoot);
  if (!xcode) {
    console.warn('[fix-ats-phase] "xcode" module not found, build phase NOT added');
    return;
  }

  const proj = xcode.project(pbxPath);
  proj.parseSync();

  const phases = proj.hash.project.objects.PBXShellScriptBuildPhase || {};
  const exists = Object.keys(phases).some(k =>
    phases[k] && typeof phases[k] === 'object' && String(phases[k].name || '').replace(/"/g, '') === PHASE_NAME);

  if (exists) {
    console.log('[fix-ats-phase] build phase already present in', xcodeproj);
    return;
  }

  const target = proj.getFirstTarget();
  proj.addBuildPhase([], 'PBXShellScriptBuildPhase', PHASE_NAME, target.uuid, {
    shellPath: '/bin/sh',
    shellScript: SCRIPT,
    // Declaring the processed Info.plist as input makes Xcode run this after it is generated
    inputPaths: ['"$(TARGET_BUILD_DIR)/$(INFOPLIST_PATH)"']
  });

  // Newer Xcode versions sandbox user scripts; the script must be allowed to edit the built plist
  proj.updateBuildProperty('ENABLE_USER_SCRIPT_SANDBOXING', 'NO');

  fs.writeFileSync(pbxPath, proj.writeSync());
  console.log('[fix-ats-phase] added "' + PHASE_NAME + '" build phase to target', target.firstTarget.name, 'in', xcodeproj);
};
