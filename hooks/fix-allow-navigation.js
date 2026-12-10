const fs = require('fs');
const path = require('path');

module.exports = function (context) {
  const platforms = (context.opts && context.opts.platforms) || [];
  if (platforms.length && !platforms.includes('ios')) return;

  const iosDir = path.join(context.opts.projectRoot, 'platforms', 'ios');
  if (!fs.existsSync(iosDir)) return;

  const appDir = fs.readdirSync(iosDir).find(d =>
    d !== 'www' && d !== 'CordovaLib' &&
    fs.existsSync(path.join(iosDir, d, 'config.xml')));
  if (!appDir) {
    console.warn('[fix-allow-navigation] iOS config.xml not found');
    return;
  }

  const file = path.join(iosDir, appDir, 'config.xml');
  const before = fs.readFileSync(file, 'utf8');

  // Broad entries only: *, http:*, https:*, *:*, http://*, https://*, http://*/*, https://*/*, *://*, *://*/*
  // (single or double quotes, self-closing or with a closing tag)
  const broad = /\s*<allow-navigation\s+href=["'](\*|(https?|\*):\*|(https?|\*):\/\/\*(\/\*)?)["']\s*(\/>|>\s*<\/allow-navigation>)/g;

  const removed = (before.match(broad) || []).length;
  const after = before.replace(broad, '');
  const remaining = after.match(/<allow-navigation[^>]*>/g) || [];

  console.log('[fix-allow-navigation] file:', file);
  console.log('[fix-allow-navigation] removed', removed, 'entries; remaining:', remaining);

  if (removed) fs.writeFileSync(file, after);
};
