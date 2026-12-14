# AnnaJyoti

*Roshni failao, Seva karo.*

Public website with an NGO directory. Plain HTML, CSS and JavaScript (no build step), backed by Supabase.

## What is here

| Path | What it is |
| --- | --- |
| `frontend/index.html` | Home page |
| `frontend/ngos.html` | NGO directory with search, city and cause filters |
| `frontend/ngo.html` | NGO profile page (`ngo.html?slug=...`) |
| `frontend/about.html`, `seva-mandal.html`, `code-of-conduct.html` | What AnnaJyoti and Seva Mandal are |
| `frontend/join.html` | Volunteer interest form (18+) |
| `frontend/contact.html` | Contact emails |
| `frontend/privacy-policy.html`, `delete-account.html`, `child-safety-standards.html` | Play Store policy pages. Keep these URLs live. |
| `frontend/js/config.js` | Supabase URL and public anon key (you fill this in) |
| `frontend/js/api.js` | Read-only Supabase client and safe rendering helpers |
| `supabase/migrations/20261214000000_init.sql` | Database tables and Row Level Security rules |

Until Supabase is configured, the directory page shows "coming soon". No demo NGOs are ever shown as verified.

## Set up Supabase (about 10 minutes, free plan is enough to start)

1. Create an account at supabase.com and click **New project**. Pick a region close to your users (for India, Mumbai if offered) and save the database password somewhere safe.
2. Open **SQL Editor > New query**, paste the whole of `supabase/migrations/20261214000000_init.sql`, and click **Run**.
3. Open **Project Settings > API**. Copy the **Project URL** and the **anon public** key.
4. Paste them into `frontend/js/config.js` as `SUPABASE_URL` and `SUPABASE_ANON_KEY`.
5. Volunteer form entries appear in **Table Editor > volunteer_applications**. The form has no rate limit; add a CAPTCHA if spam appears.
6. Add your first real NGO in **Table Editor > ngos**. Set `status` to `verified` for it to appear on the site.

Important:

- The **anon** key is safe to put in the website, because the database only lets visitors read verified NGOs.
- Never put the **service_role** key in this repo or in `config.js`.
- Private NGO details (registration number, email, phone) go in the `ngo_private` table, which the public API cannot read.

## Local preview

From the `frontend` folder run `python3 -m http.server 8000` and open http://localhost:8000.

## Next

Seva Mandal logins, campaigns, payments and the admin panel are planned in the architecture doc and will be added in later phases, after the foundation is registered.
