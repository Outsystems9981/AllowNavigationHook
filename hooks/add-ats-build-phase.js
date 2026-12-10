const fs = require('fs');
const path = require('path');

// Adds a "Run Script" build phase to the iOS app target. It runs inside the Xcode build,
// after Info.plist is processed and before code signing, and sets the ATS arbitrary-load
// flags to false in the FINAL Info.plist of the built app.
//
// IMPORTANT: cordova-ios keeps the parsed Xcode project CACHED in memory and writes that
// cached copy back during the build (e.g. "Set CODE_SIGN_STYLE ..."), which erases any
// change made to project.pbxproj on disk. So the phase is added to cordova-ios's own cached
// project object (same module instance cordova-ios uses), then written.
const PHASE_NAME = 'Fix ATS (restrict-navigation)';

const SCRIPT = [
  'PLIST="${TARGET_BUILD_DIR}/${INFOPLIST_PATH}"',
  'echo "[fix-ats-xcode] source plist: ${SRCROOT}/${INFOPLIST_FILE}"',
  '/usr/libexec/PlistBuddy -c "Print :NSAppTransportSecurity" "${SRCROOT}/${INFOPLIST_FILE}" || true',
  'echo "[fix-ats-xcode] built plist: $PLIST"',
  'for KEY in NSAllowsArbitraryLoads NSAllowsArbitraryLoadsInWebContent NSAllowsArbitraryLoadsForMedia; do',
  '  if /usr/libexec/PlistBuddy -c "Print :NSAppTransportSecurity:$KEY" "$PLIST" >/dev/null 2>&1; then',
  '    /usr/libexec/PlistBuddy -c "Set :NSAppTransportSecurity:$KEY false" "$PLIST" && echo "[fix-ats-xcode] $KEY set to false"',
  '  fi',
  'done',
  'echo "[fix-ats-xcode] final ATS:"',
  '/usr/libexec/PlistBuddy -c "Print :NSAppTransportSecurity" "$PLIST" || echo "[fix-ats-xcode] no NSAppTransportSecurity key"'
].join('\\n');

function tryRequire(id, paths) {
  try { return require(require.resolve(id, { paths })); } catch (e) { return null; }
}

function phaseExists(xcodeproj) {
  const phases = xcodeproj.hash.project.objects.PBXShellScriptBuildPhase || {};
  return Object.keys(phases).some(k =>
    phases[k] && typeof phases[k] === 'object' && String(phases[k].name || '').replace(/"/g, '') === PHASE_NAME);
}

function addPhase(xcodeproj) {
  const target = xcodeproj.getFirstTarget();
  xcodeproj.addBuildPhase([], 'PBXShellScriptBuildPhase', PHASE_NAME, target.uuid, {
    shellPath: '/bin/sh',
    shellScript: SCRIPT,
    // Declaring the processed Info.plist as input makes Xcode run this after it is generated
    inputPaths: ['"$(TARGET_BUILD_DIR)/$(INFOPLIST_PATH)"']
  });
  // Newer Xcode versions sandbox user scripts; the script must be allowed to edit the built plist
  xcodeproj.updateBuildProperty('ENABLE_USER_SCRIPT_SANDBOXING', 'NO');
  return target.firstTarget.name;
}

module.exports = function (context) {
  const tag = '[fix-ats-phase][' + (context.hook || 'hook') + ']';
  const platforms = (context.opts && context.opts.platforms) || [];
  if (platforms.length && !platforms.includes('ios')) return;

  const projectRoot = context.opts.projectRoot;
  const iosDir = path.join(projectRoot, 'platforms', 'ios');
  if (!fs.existsSync(iosDir)) return;

  const xcodeprojName = fs.readdirSync(iosDir).find(n => n.endsWith('.xcodeproj'));
  if (!xcodeprojName) {
    console.warn(tag, '.xcodeproj not found in', iosDir);
    return;
  }
  const pbxPath = path.join(iosDir, xcodeprojName, 'project.pbxproj');

  // 1. Preferred: cordova-ios's own cached project object (resolved exactly like platforms/ios/cordova/Api.js)
  const lookup = [path.join(iosDir, 'cordova'), projectRoot];
  const projectFile = tryRequire('cordova-ios/lib/projectFile', lookup);
  if (projectFile && typeof projectFile.parse === 'function') {
    try {
      const project = projectFile.parse({ root: iosDir, pbxproj: pbxPath });
      if (phaseExists(project.xcode)) {
        console.log(tag, 'build phase already present (cordova-ios cached project)');
        return;
      }
      const name = addPhase(project.xcode);
      project.write();
      console.log(tag, 'added "' + PHASE_NAME + '" to target', name, 'via cordova-ios cached project (survives the build-time rewrite)');
      return;
    } catch (e) {
      console.warn(tag, 'cordova-ios cached project not usable, falling back:', e.message);
    }
  }

  // 2. Fallback: edit the file and drop cordova-ios's cache so it re-reads the file
  const xcode = tryRequire('xcode', lookup.concat([path.join(projectRoot, 'node_modules', 'cordova-ios')]));
  if (!xcode) {
    console.warn(tag, '"xcode" module not found, build phase NOT added');
    return;
  }
  const proj = xcode.project(pbxPath);
  proj.parseSync();
  if (phaseExists(proj)) {
    console.log(tag, 'build phase already present in', xcodeprojName);
  } else {
    const name = addPhase(proj);
    fs.writeFileSync(pbxPath, proj.writeSync());
    console.log(tag, 'added "' + PHASE_NAME + '" to target', name, 'in', xcodeprojName, '(file fallback)');
  }
  if (projectFile && typeof projectFile.purgeProjectFileCache === 'function') {
    projectFile.purgeProjectFileCache(iosDir);
    console.log(tag, 'purged cordova-ios project cache');
  }
};
