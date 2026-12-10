# cordova-plugin-restrict-navigation

Removes the wildcard `allow-navigation` entries (`*`, `http://*/*`, `https://*/*`, ...) from the iOS `config.xml` and allows navigation only to the app host.

## OutSystems Extensibility Configurations

```json
{
  "plugin": {
    "url": "https://github.com/<org>/cordova-plugin-restrict-navigation.git#v1.0.0",
    "variables": [
      { "name": "ALLOWED_HOST", "value": "yourapp.yourdomain.sa" }
    ]
  }
}
```

## Verify

Look for `[fix-allow-navigation]` in the MABS build log, then:

```bash
unzip -p MyApp.ipa 'Payload/*.app/config.xml' | grep -i allow-navigation
```
