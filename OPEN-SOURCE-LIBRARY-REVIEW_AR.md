# تقييم المكتبات المفتوحة المصدر

تمت مراجعة المصادر الرسمية في 12 ديسمبر 2026 قبل إضافة أي اعتماد.

| المشروع | الترخيص/الحالة | القرار |
|---|---|---|
| [SheetJS](https://github.com/SheetJS/sheetjs) | Apache-2.0، الإصدار المعلن 0.20.3 | لم يُضف. التطبيق يملك قارئ XLSX/CSV مخصصاً واختبارات حماية للأرقام والملفات؛ الاستبدال يحتاج benchmark وقياس payload، وقد يضيف حجماً كبيراً إلى PWA بلا build step. |
| [office-kit/xlsx](https://github.com/office-kit/xlsx) | MIT، `@office-kit/xlsx` 0.28.0، pre-1.0 alpha، ESM-only وNode >=22 | لم يُضف. غير مناسب حالياً لاستقرار التطبيق وغياب build step، ولا توجد حاجة مثبتة لميزات XLSX إضافية. |
| [Zod](https://github.com/colinhacks/zod) | MIT، v4.6.7 | لم يُضف. `data-integrity-engine.js` يوفر تحققاً مركزياً صغيراً ومتوافقاً مع المتصفح وNode دون زيادة bundle أو تعقيد التوزيع. |
| [decimal.js](https://github.com/MikeMcl/decimal.js) | MIT، v10.6.0 | لم يُضف. الحساب الحالي قائم على تمثيل عشري دقيق بـ `BigInt` ومغطى باختبارات، واستبداله قد يزيد الحجم دون فائدة مثبتة. |
| [fast-check](https://github.com/dubzzz/fast-check) | MIT، v4.11.0 | موجود بالفعل كـ devDependency ويُستخدم في اختبارات الخصائص. تم توسيع الاختبارات بدلاً من إضافة نسخة ثانية. |
| [Vitest](https://github.com/vitest-dev/vitest) | MIT، v5.1.2 ويتطلب Node >=22.12 وVite >=6.4 | لم يُضف. الاختبارات الحالية تعمل مع Node وPlaywright؛ إدخاله الآن سيضيف إعداد Vite دون فائدة لازمة. |

## المراجع الرسمية

- SheetJS: https://docs.sheetjs.com/docs/getting-started/installation/standalone/
- SheetJS license: https://github.com/SheetJS/sheetjs/blob/master/LICENSE
- office-kit/xlsx: https://github.com/office-kit/xlsx
- Zod: https://zod.dev/
- decimal.js: https://github.com/MikeMcl/decimal.js
- fast-check: https://fast-check.dev/docs/introduction/getting-started/
- Vitest: https://vitest.dev/guide/

**النتيجة:** لم تُضف أي مكتبة جديدة؛ القرار مبني على عدم تكرار وظائف سليمة، وتقليل مخاطر PWA الثابتة، والحفاظ على حجم وأداء التطبيق.
