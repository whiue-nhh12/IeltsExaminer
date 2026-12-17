# IELTS Speaking Coach

Local IELTS Speaking practice app with full-test and single-question modes, WAV recording, Gemini feedback, optional Azure pronunciation assessment, SQLite history, and detailed results.

## Run locally
1. Install Node.js 20 or later.
2. Copy `.env.example` to `.env` and set `GEMINI_API_KEY`. Set Azure key and region to enable Azure IPA/prosody assessment.
3. Run `npm install`, `npm run db:push`, `npm run db:seed`, then `npm run dev`.
4. Open http://localhost:3000.

The app uses a local guest profile. Audio is stored in `./uploads`. Configure persistent/private storage before deploying to a serverless host. Gemini is required for grading; Azure is optional and falls back to Gemini audio assessment.