const fs = require('fs');
const path = require('path');

// before_prepare: removes the wildcard <access origin="*"> and wildcard <allow-navigation>
// entries from the project's ROOT config.xml, BEFORE cordova-ios generates Info.plist.
// cordova-ios writes NSAllowsArbitraryLoads = true for any "*" entry, so without them it
// never writes it at all. <access origin="*"> is replaced by the app host when known.
const PLUGIN_ID = 'cordova-plugin-restrict-navigation';
const BROAD_NAV = /\s*<allow-navigation\s+href=["'](\*|(https?|\*):\*|(https?|\*):\/\/\*(\/\*)?)["'][^>]*?(\/>|>\s*<\/allow-navigation>)/g;
const BROAD_ACCESS = /\s*<access\s+[^>]*origin=["'](\*|(https?|\*):\/\/\*(\/\*)?)["'][^>]*?(\/>|>\s*<\/access>)/g;

function readJson(f) {
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; }
}

function findAllowedHost(root, configXml) {
  const fromXml = configXml.match(new RegExp('<plugin[^>]*name=["\']' + PLUGIN_ID +
    '["\'][^>]*>[\\s\\S]*?<variable[^>]*name=["\']ALLOWED_HOST["\'][^>]*value=["\']([^"\']+)["\']'));
  if (fromXml) return fromXml[1];
  const pkg = readJson(path.join(root, 'package.json'));
  const p = pkg && pkg.cordova && pkg.cordova.plugins && pkg.cordova.plugins[PLUGIN_ID];
  if (p && p.ALLOWED_HOST) return p.ALLOWED_HOST;
  const fetch = readJson(path.join(root, 'plugins', 'fetch.json'));
  const fv = fetch && fetch[PLUGIN_ID] && fetch[PLUGIN_ID].variables;
  if (fv && fv.ALLOWED_HOST) return fv.ALLOWED_HOST;
  const ios = readJson(path.join(root, 'platforms', 'ios', 'ios.json'));
  const iv = ios && ios.installed_plugins && ios.installed_plugins[PLUGIN_ID];
  if (iv && iv.ALLOWED_HOST) return iv.ALLOWED_HOST;
  return null;
}

module.exports = function (context) {
  const tag = '[fix-root-config]';
  const platforms = (context.opts && context.opts.platforms) || [];
  if (platforms.length && !platforms.includes('ios')) return;

  const root = context.opts.projectRoot;
  const file = path.join(root, 'config.xml');
  if (!fs.existsSync(file)) {
    console.warn(tag, 'root config.xml not found');
    return;
  }

  const before = fs.readFileSync(file, 'utf8');
  const nav = (before.match(BROAD_NAV) || []).length;
  const acc = (before.match(BROAD_ACCESS) || []).length;
  let after = before.replace(BROAD_NAV, '');

  if (acc) {
    after = after.replace(BROAD_ACCESS, '');
    const host = findAllowedHost(root, before);
    if (host && !after.includes('origin="https://' + host + '"')) {
      after = after.replace(/(<widget\b[^>]*>)/, '$1\n    <access origin="https://' + host + '" />');
    }
    console.log(tag, 'access origin="*" replaced by:', host ? 'https://' + host : '(none, host not found)');
  }

  console.log(tag, 'removed', nav, 'wildcard allow-navigation and', acc, 'wildcard access entries from', file);
  if (after !== before) fs.writeFileSync(file, after);
};
