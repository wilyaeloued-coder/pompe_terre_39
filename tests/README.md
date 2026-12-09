# اختبارات التدقيق

هذه الاختبارات تعمل على Chromium محليًا ولا تتصل بحساب Firebase حقيقي. التطبيق نفسه لا يضيف اعتماديات أو build step.

```bash
npm install --prefix /tmp/pompe-playwright playwright@1.65.2 --no-save
python3 -m http.server 8765 --bind 127.0.0.1
NODE_PATH=/tmp/pompe-playwright/node_modules node tests/audit_after.js
NODE_PATH=/tmp/pompe-playwright/node_modules node tests/plate_forms.js
NODE_PATH=/tmp/pompe-playwright/node_modules node tests/legacy_preservation.js
NODE_PATH=/tmp/pompe-playwright/node_modules node tests/sync_mock.js
NODE_PATH=/tmp/pompe-playwright/node_modules node tests/security.js
NODE_PATH=/tmp/pompe-playwright/node_modules node tests/performance_20k.js
NODE_PATH=/tmp/pompe-playwright/node_modules node tests/accounting_day_delete.js
NODE_PATH=/tmp/pompe-playwright/node_modules node tests/xlsx_roundtrip.js
NODE_PATH=/tmp/pompe-playwright/node_modules node tests/summary_not_truck.js
```

`audit_before.js` يحتفظ بلقطة سلوك ما قبل الإصلاح، بينما بقية الملفات تتحقق من السلوك بعد الإصلاح. `sync_mock.js` يستعمل اعتراضات Playwright فقط ولا يرسل طلبات إلى Firebase الحقيقي.
