# 04 · תכנית מסירה ופרומפטים להעתקה

> **עדכון 15.12.2026:** מסמך זה עודכן לפי 00-Decisions.md, שגובר עליו. הפיתוח נעשה עם Claude Code בתוך Cursor. גרסה 1 היא אפליקציית React בלבד, ללא Artifact, Claude Data או MCP.

## סדר עבודה

היחידות בטבלה הן חבילות עבודה, לביצוע לפי הסדר. הבעלים מבצע את פעולות החשבון והפריסה. אין צורך במידע בנקאי לשלב הראשון.

| שלב | תלות | תוצר ושער מעבר |
|---|---|---|
| P0 · הגדרה | בעלים | מאגר GitHub פרטי, מניעת הכנסת מידע רגיש, 00-Decisions.md, סביבת דמה. הבעלים פותח חשבון ותקציב לפני שימוש ב־AWS |
| P1 · נתונים | — | קליטת שתי הדוגמאות, יחידות אגורות, התאמת כרטיסים, סיווג לפי כללים, כל המדדים, גרסת JSON והיסטוריה. בדיקות אוטומטיות מול התוצאות הצפויות כולל טעינה חוזרת |
| P2 · אפליקציה | אחרי חוזה P1 | אפליקציית React בעברית RTL ומובייל, מול Owner API מדומה וה־JSON הסינתטי. כל חלקי המסך ממסמך 01, תכנון חיסכון, העלאה וכפתור ״איפה אפשר לצמצם?״ שמעתיק שאלה |
| P3 · סביבת פיתוח | אחרי תקציב | CDK לשלוש פונקציות Lambda, Cognito, API Gateway, DynamoDB, S3 ו־Amplify. בדיקת תכנית פריסה ועלות, פריסת dev בידי הבעלים ובדיקת לחיצה כפולה |
| P4 · בקרת איכות | P3 | כל בדיקות הקבלה, הפרדת מידע, תרגול גיבוי וחזרה, הפעלה עם קובץ ייצוא אישי של הפועלים בייצור פרטי אחרי אישור |
| P5 · בנק | רק אחרי מפרט ואישורים | מתאם REST רשמי, טווח שלושה חודשים, השוואה לדוח מקור, חפיפה מול קבצים ובדיקת ניתוק |
| בהמשך | מחוץ לגרסה | MCP לקריאה בלבד ל־Claude, Claude Data, צ׳אט משובץ, ייבוא קובץ מקס, חשבון IBI, סנכרון מתוזמן והודעות. אין לכתוב אותם כעת |

בכל שלב דרוש סיכום קצר עם קבצים שהשתנו, בדיקות שהורצו ותוצאות אמיתיות, בדיקות שטרם בוצעו, עלות חדשה, החלטות חסרות ודרך חזרה. המשך פיתוח מקומי גם כשהבנק או חשבון AWS עדיין אינם זמינים.

## 1 · פתיחה ב־Claude Code (בתוך Cursor), משורש המאגר

```text
Act as lead engineer for my private Hebrew personal-finance project. Read CLAUDE.md, 00-Decisions.md (it overrides everything else), all numbered Markdown files and fixtures/manifest.json. Implement P0 and P1 only. Use the synthetic files only. First inspect the repository and preserve any existing work.

Build a runnable local Python package with typed models, CSV and XLSX parsers, preview/commit, deterministic rule-based categorization with manual overrides, a SQLite local test repository behind interfaces, deterministic analytics and a sample run exporting a small versioned dashboard JSON. Use integer agorot. Write tests before implementation against fixtures/expected.json. Run the suite, demonstrate two identical imports, and generate a second demo revision by adding delta.csv. Include reproducible setup commands and a Hebrew explanation. Never hardcode the fixture totals into production calculations.

Stop after P1 and report evidence. No AWS deployment, uploads, external account changes, publication, real bank integration, paid model API, Artifact, Claude Data or MCP.
```

## 2 · אפליקציית React (P2)

```text
Read 00-Decisions.md and 01-Product.md. Implement P2: a React + TypeScript + Vite app in portal/, Hebrew RTL, mobile 360px and desktop, consuming the P1 dashboard JSON through a typed client for the Owner API contract in 02-Engineering.md, backed by a local mock. Implement all screen sections from 01-Product.md except embedded chat. The "איפה אפשר לצמצם?" button copies a prepared question with the filtered month data to the clipboard. Mark demo data clearly. Accessibility per 01-Product.md. No AI calls, no secrets in the browser, no deployment.
```

## 3 · תשתית CDK (P3)

```text
Read 00-Decisions.md, 02-Engineering.md and 03-AWS.md. Implement P3 in a separate change set: reviewable CDK v2 TypeScript for eu-central-1 with stage-specific names (FinanceDevCore, FinanceDevApp), IAM separation for the three Lambdas (Owner API, Ingest & Analytics, Bank Sync in mock mode), a typed OpenAPI 3.1 owner API, Cognito with TOTP and closed sign-up, private short-lived import staging, a DynamoDB ledger and Amplify hosting for manual build upload. Test locally with a fake bank provider and mock identity. Provide a cost worksheet and cdk synth assertions. Never create a NAT gateway, periodic job, projection table, MCP endpoint or real bank secret. No real deployment.
```

## 4 · שלב הבא: MCP לקריאה בלבד (לא בגרסה 1)

```text
Read 00-Decisions.md and the MCP section of 02-Engineering.md. Implement a read-only remote MCP for Claude conversations only, with a separate projection table, a separate reader Lambda and OAuth via Cognito plus custom metadata discovery. Include an owner-run checklist for registered OAuth client, metadata discovery, token audience, scoped access, consent and revocation. Document unsupported combinations. Do not grant any write permission to the MCP role.
```
