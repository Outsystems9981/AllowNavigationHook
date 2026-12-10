const fs = require('fs');
const path = require('path');

// before_prepare: removes the wildcard <allow-navigation> entries (*, http:*, https:*,
// http://*/*, https://*/* ...) from the project's ROOT config.xml, before cordova-ios
// generates the platform config.xml and Info.plist.
// <access> entries are NOT touched: <access origin="*"> stays as it is.
const BROAD_NAV = /\s*<allow-navigation\s+href=["'](\*|(https?|\*):\*|(https?|\*):\/\/\*(\/\*)?)["'][^>]*?(\/>|>\s*<\/allow-navigation>)/g;

module.exports = function (context) {
  const tag = '[fix-root-config]';
  const platforms = (context.opts && context.opts.platforms) || [];
  if (platforms.length && !platforms.includes('ios')) return;

  const file = path.join(context.opts.projectRoot, 'config.xml');
  if (!fs.existsSync(file)) {
    console.warn(tag, 'root config.xml not found');
    return;
  }

  const before = fs.readFileSync(file, 'utf8');
  const nav = (before.match(BROAD_NAV) || []).length;
  const after = before.replace(BROAD_NAV, '');

  console.log(tag, 'removed', nav, 'wildcard allow-navigation entries from', file, '(access entries unchanged)');
  if (after !== before) fs.writeFileSync(file, after);
};
