# Relay (Google Gemini, free tier)

## 1. Get a free key
Go to https://aistudio.google.com/apikey, sign in, and create a key. Do not add billing: that keeps it on the free tier.
Check your real limits at https://aistudio.google.com/rate-limit and set SITE_REQUESTS_PER_DAY just below them.

## 2. Try it on your computer
Install Node.js 20.12 or newer, unzip, open a terminal in the folder:

    npm install
    cp .env.example .env      (Windows: copy .env.example .env)
    (paste your key into .env)
    npm start

Open http://localhost:3000

## 3. Put it on your own web host
The host must run Node.js. Static hosts (GitHub Pages, Netlify Drop) will not work. Render is one example; check its current free plan.
1. Upload the folder to a private GitHub repository (.env is left out).
2. Create a web service. Build command: `npm install`. Start command: `npm start`.
3. Add GEMINI_API_KEY and TRUST_PROXY=1 in the host's environment settings.
4. Share the address the host gives you.

## Read before launching
Google's terms: https://ai.google.dev/gemini-api/terms
- Users must be 18 or older, and the site must not be likely to be used by under-18s.
- Free-tier messages and files can be used by Google and read by human reviewers.
- The terms describe the service as for business or professional use, not consumer use. Check that your site is allowed.
- Visitors in the EEA, Switzerland or the UK may only be served with a paid plan.
Never share your key.

## How it works
Server (checks limits and files) -> Solver (one Gemini request) -> Checker (optional "Double-check" switch, one more request).
There is no web search. Chats, projects and preferences stay in each visitor's browser.
`lessons.txt` holds instructions that apply to everyone.
Daily counts are kept in `data/usage.json`; a host that wipes files on restart resets them (Google's own limit still applies).
