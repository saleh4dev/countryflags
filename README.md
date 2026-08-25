# مسابقة الأعلام

لعبة غرف مباشرة: القائد ينشئ غرفة برمز وباركود، الأعضاء يدخلون بأسمائهم، ثم تُدار الجولات وتظهر النتيجة والفائز.

## GitHub + Render

1. ارفع المشروع إلى GitHub.
2. في [Render](https://dashboard.render.com) أنشئ **Web Service** من المستودع.
3. الإعدادات:
   - **Runtime:** Node
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
4. أضف متغيرات البيئة لاتصال MySQL على Render (أو أي قاعدة MySQL خارجية):

```
MYSQL_HOST=
MYSQL_PORT=3306
MYSQL_DATABASE=
MYSQL_USER=
MYSQL_PASSWORD=
```

الجداول تُنشأ تلقائياً عند أول تشغيل. لا حاجة لتشغيل MySQL على جهازك.
