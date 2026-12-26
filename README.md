![SociagramX project banner](assets/project-banner.svg)

<div align="center">
  <h1>🌐 SociagramX</h1>
  <p><strong>A social space to share moments, discover people, and stay connected.</strong></p>
  <p>
    <img src="https://img.shields.io/badge/Frontend-HTML%20%7C%20CSS%20%7C%20JavaScript-E34F26?style=for-the-badge" alt="HTML CSS JavaScript" />
    <img src="https://img.shields.io/badge/Backend-Supabase-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase" />
    <img src="https://img.shields.io/badge/Status-In%20Development-8B5CF6?style=for-the-badge" alt="In development" />
  </p>
  <p>
    <a href="https://sociagramx.netlify.app/">Open the SociagramX deployment ↗</a>
  </p>
</div>

---

## About the project

**SociagramX** is a multi-page social networking web application built with HTML, CSS, and JavaScript, with Supabase providing authentication and data services. The project brings common social experiences—posting, discovering content, following people, messaging, and managing a profile—into one responsive web interface.

The repository is actively developed. Individual modules depend on the connected Supabase project, database schema, storage configuration, and Row Level Security (RLS) policies.

## Application areas

| Area | What it covers |
|---|---|
| Authentication | Login, registration, account recovery, and session handling |
| Home and dashboard | Main social feed and navigation |
| Posts | Create posts and interact with social content |
| Stories and Reels | Dedicated short-form and temporary-content experiences |
| Explore and search | Discover people, posts, and hashtags |
| Profiles and relationships | Profile pages, followers, following, and follow requests |
| Messages | Conversation interface and message attachments |
| Notifications | Activity and notification views |
| Saved posts | Bookmarked content |
| Creator tools | Creator-oriented views and tools |
| Settings and safety | Account settings, privacy, blocking, and reporting flows |

> The repository contains these application sections. The availability of each data-driven action depends on the deployed backend configuration and the current implementation.

## Technology stack

| Technology | Role |
|---|---|
| HTML5 | Page structure |
| CSS3 | Responsive layouts and visual design |
| Vanilla JavaScript | Application logic and UI interactions |
| Supabase Auth | User authentication and sessions |
| Supabase PostgreSQL | Application data |
| Supabase Storage | Media and message attachments |
| Cloudflare Turnstile | Bot-protection challenge on supported auth flows |
| Netlify | Web deployment |
| Git and GitHub | Version control |

## How it is structured

SociagramX uses a multi-page frontend. Page-specific HTML, CSS, and JavaScript files are organized alongside shared application scripts.

```text
SociagramX/
├── index.html
├── login/
├── signup/
├── dashboard/
├── explore/
├── messages/
├── notifications/
├── profile/
├── stories/
├── reels/
├── bookmarks/
├── create-post/
├── create-story/
├── create-reel/
├── settings/
├── css/                 # Shared styles
├── js/
│   ├── config.js        # Supabase and Turnstile public configuration
│   ├── auth.js          # Authentication and session flows
│   ├── api.js           # Supabase data access
│   ├── app.js           # Shared application behavior
│   └── ...
└── assets/
```

### High-level architecture

```text
Browser
  │
  ├── HTML / CSS / JavaScript pages
  │
  └── Supabase client
        ├── Supabase Auth
        ├── PostgreSQL + RLS
        └── Supabase Storage
```

Data access is performed through the Supabase client. Database policies—not UI checks alone—must enforce which records a signed-in user can read or change.

## Run locally

The frontend is a static multi-page web application; a Node.js build step is not required for the current setup.

1. Clone the repository (you need access to this private repository):

   ```bash
   git clone https://github.com/1461yogesh/SociagramX.git
   cd SociagramX
   ```

2. Start a local web server from the project root:

   **Python**
   ```bash
   python -m http.server 5500
   ```

3. Open [http://localhost:5500](http://localhost:5500) in your browser.

Opening individual HTML files directly with `file://` is not recommended; use a local HTTP server so page routes, scripts, and browser authentication callbacks work as expected.

## Supabase and authentication setup

The client configuration is maintained in `js/config.js`.

1. Use the Supabase project URL and a browser-safe **publishable/anon key**.
2. Configure the required authentication providers and redirect URLs in the Supabase dashboard.
3. Configure the Cloudflare Turnstile site key for the supported authentication forms.
4. Apply the database schema and configure RLS policies for every table.
5. Configure the storage buckets and access policies used for post media and message attachments.
6. Add the deployed site and local development URLs to the relevant authentication redirect allow-lists.

**Security notes**

- A Supabase publishable/anon key is intended for browser use; it is not a substitute for RLS.
- Never place a Supabase `service_role` or other privileged secret in frontend code.
- Keep provider secrets on trusted server-side infrastructure.
- Test access policies with separate user accounts before using real user data.

## Deployment

The repository's configured deployment URL is:

**[https://sociagramx.netlify.app/](https://sociagramx.netlify.app/)**

For production, confirm the deployment's Supabase redirect URLs, Turnstile domain settings, storage policies, and database RLS policies all match the deployed domain.

## Development notes

The project is being improved iteratively. Useful next steps include:

- Add current screenshots for the main application pages.
- Document the database schema and required RLS policies alongside backend changes.
- Test authentication, uploads, messaging, and privacy flows with multiple accounts.
- Add automated checks for important user journeys and responsive layouts.

## Developer

**Yogesh Kumar**  
GitHub: [@1461yogesh](https://github.com/1461yogesh)

---

<div align="center">
  <strong>SociagramX — Connect. Share. Discover.</strong>
  <p><sub>Built with curiosity and a focus on thoughtful social experiences.</sub></p>
</div>
