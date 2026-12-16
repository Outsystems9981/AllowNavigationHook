const fs = require('fs');
const path = require('path');

// Permissions this app does not need (barcode = CAMERA, notifications = their own set, both kept)
const REMOVE = [
  'android.permission.RECORD_AUDIO',
  'android.permission.MODIFY_AUDIO_SETTINGS',
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.ACCESS_BACKGROUND_LOCATION'
];

const TOOLS_NS = 'xmlns:tools="http://schemas.android.com/tools"';

module.exports = function (context) {
  const platforms = (context.opts && context.opts.platforms) || [];
  if (platforms.length && !platforms.includes('android')) return;

  const root = path.join(context.opts.projectRoot, 'platforms', 'android');
  const candidates = [
    path.join(root, 'app', 'src', 'main', 'AndroidManifest.xml'), // cordova-android 7+
    path.join(root, 'AndroidManifest.xml')                         // older layout
  ];
  const file = candidates.find(f => fs.existsSync(f));
  if (!file) {
    console.warn('[fix-android-permissions] AndroidManifest.xml not found');
    return;
  }

  let xml = fs.readFileSync(file, 'utf8');
  const removed = [];

  // 1. Remove entries added directly by Cordova plugins (and any earlier markers, so reruns stay clean)
  for (const p of REMOVE) {
    const esc = p.replace(/\./g, '\\.');
    const re = new RegExp(
      '\\s*<uses-permission(-sdk-23)?\\s[^>]*android:name="' + esc + '"[^>]*?(/>|>\\s*</uses-permission(-sdk-23)?>)', 'g');
    const hits = (xml.match(re) || []).filter(m => !m.includes('tools:node="remove"')).length;
    if (hits) removed.push(p.split('.').pop());
    xml = xml.replace(re, '');
  }

  // 2. Make sure the tools namespace is declared on <manifest>
  if (!xml.includes('xmlns:tools=')) {
    xml = xml.replace(/<manifest\b/, '<manifest ' + TOOLS_NS);
  }

  // 3. Add tools:node="remove" markers so the Gradle manifest merger also drops
  //    these permissions if a library (AAR) brings them in
  const markers = REMOVE.map(p =>
    '\n    <uses-permission android:name="' + p + '" tools:node="remove" />').join('');
  xml = xml.replace(/(<manifest\b[^>]*>)/, '$1' + markers);

  fs.writeFileSync(file, xml);

  const left = (xml.match(/<uses-permission[^>]*android:name="[^"]+"(?![^>]*tools:node="remove")[^>]*>/g) || [])
    .map(m => m.match(/android:name="([^"]+)"/)[1].split('.').pop());
  console.log('[fix-android-permissions] file:', file);
  console.log('[fix-android-permissions] removed:', removed.length ? removed : 'none found directly');
  console.log('[fix-android-permissions] remaining permissions:', left);
};
