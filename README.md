# 🌐 SociagramX — Modern Social Networking Platform

\<p align="center">   \<strong>A Next-Generation Social Media Experience\</strong> \</p>

\<p align="center">   A modern, full-featured social networking web application designed to connect people, share experiences, communicate in real time, and build meaningful digital communities. \</p>

\<p align="center">   \<img src="[https://img.shields.io/badge/Project-SociagramX-blueviolet?style=for-the-badge](https://img.shields.io/badge/Project-SociagramX-blueviolet?style=for-the-badge)" />   \<img src="[https://img.shields.io/badge/Status-Active-success?style=for-the-badge](https://img.shields.io/badge/Status-Active-success?style=for-the-badge)" />   \<img src="[https://img.shields.io/badge/Platform-Web-blue?style=for-the-badge](https://img.shields.io/badge/Platform-Web-blue?style=for-the-badge)" /> \</p>

---

## 📌 1. Project Overview

**SociagramX** is a modern social networking platform inspired by the functionality of popular social media applications.

The platform provides users with an interactive environment where they can create profiles, publish posts, share stories, watch reels, interact with other users, exchange messages, and build social connections.

The primary objective of SociagramX is to develop a complete social networking ecosystem with an emphasis on user experience, authentication, privacy, security, real-time interactions, and scalable backend architecture.

Unlike a basic social media interface, SociagramX integrates multiple social networking features into a unified web application.

## ✨ 2. Key Features

### 👤 User Management & Profiles

- User registration and login.
- Email/password authentication.
- Google OAuth authentication.
- User profile creation and management.
- Profile photographs and account information.
- Edit Profile functionality.
- Followers and following system.
- Public and private account support.

### 📰 Social Feed

- Create and publish posts.
- Upload and share media.
- Like and comment on posts.
- Bookmark and save posts.
- Explore content from other users.
- Personalized social feed.

### 📸 Stories & Reels

- Share temporary stories.
- View stories from other users.
- Story interaction and viewing functionality.
- Short-form video content through Reels.
- Dedicated Reels browsing experience.

### 💬 Messaging

- User-to-user messaging.
- Conversation management.
- Real-time communication architecture.
- Message-related interface and interactions.
- Media attachment support where configured.

### 🔔 Notifications

- Notifications interface.
- Social interaction alerts.
- Follow-related activity.
- Engagement notifications.

### 🔎 Explore & Discovery

- Discover users and content.
- Search functionality.
- Trending topics.
- Suggested accounts.
- Content discovery experience.

### ⚙️ Account & Settings

- Account settings.
- Privacy-related functionality.
- Profile management.
- Session management.
- Logout functionality.

### 📊 Advanced Platform Features

- Creator dashboard capabilities.
- Recommendation functionality.
- Administrative and moderation features.
- Security improvements.
- Real-time social experience enhancements.

## 🛠️ 3. Technology Stack

| Technology               | Purpose                               |
| ------------------------ | ------------------------------------- |
| HTML5                    | Application structure                 |
| CSS3                     | Styling and responsive layouts        |
| JavaScript               | Frontend functionality                |
| Supabase                 | Backend platform                      |
| PostgreSQL               | Relational database                   |
| Supabase Auth            | Authentication and session management |
| Supabase Storage         | Media storage                         |
| Supabase Realtime        | Real-time capabilities                |
| Row Level Security (RLS) | Database access protection            |
| Google OAuth             | Social authentication                 |
| Cloudflare Turnstile     | CAPTCHA and bot protection            |
| Netlify                  | Deployment and hosting                |
| Git & GitHub             | Version control                       |

## 🏗️ 4. System Architecture

SociagramX follows a client-server architecture supported by Supabase backend services.

```text
                USER
                  |
                  v
          SOCIAGRAMX FRONTEND
          HTML + CSS + JavaScript
                  |
                  v
           SUPABASE CLIENT
                  |
       +----------+-----------+
       |          |           |
       v          v           v
   SUPABASE    POSTGRESQL   STORAGE
     AUTH       DATABASE     MEDIA
       |          |           |
       +----------+-----------+
                  |
                  v
          REALTIME SERVICES
                  |
                  v
          SOCIAL INTERACTIONS
```

### Frontend

The frontend provides the complete user-facing experience, including navigation, profiles, posts, stories, reels, messaging, notifications, and settings.

### Backend

Supabase provides the backend infrastructure, including authentication, database access, storage, and real-time capabilities.

### Database

PostgreSQL stores application information such as user profiles, posts, social relationships, comments, likes, and other supported application data.

### Security

Row Level Security policies help ensure that users can access and modify only the data permitted by the configured database policies.

## 🔐 5. Authentication & Security

Security is an important part of SociagramX.

Implemented security-related capabilities include:

- Supabase authentication.
- Email and password login.
- Google OAuth login.
- Session-based access management.
- Protected application pages.
- Row Level Security policies.
- Cloudflare Turnstile integration.
- Private media storage configuration.
- User privacy controls.

**Important:** Actual security depends on the deployed database policies, storage permissions, authentication settings, and server-side configuration.

## 🗄️ 6. Database & Backend Services

SociagramX uses Supabase with PostgreSQL as its primary database.

The database supports different application modules, including:

- User profiles.
- Posts and social content.
- Followers and following.
- Likes and comments.
- Bookmarks.
- Stories and story views.
- Hashtags and post categorization.
- Messaging-related data.
- Notifications.
- Other supported platform features.

The existing database schema is maintained as the foundation of the application.

## 🚀 7. Live Application

**Live Website:** [https://sociagram.netlify.app/](https://sociagram.netlify.app/)

**Alternative Deployment:** [https://sociagramx.netlify.app/](https://sociagramx.netlify.app/)

**GitHub Repository:** [ADD YOUR GITHUB REPOSITORY LINK]

## 💻 8. Installation & Setup

### Prerequisites

- Git
- A modern web browser.
- Supabase account.
- Code editor (VS Code recommended).
- Node.js only if required by the project's build tooling.

### Step 1: Clone Repository

```bash
git clone [GITHUB_REPOSITORY_URL]
```

### Step 2: Open Project

```bash
cd SociagramX
```

### Step 3: Configure Supabase

Create or configure your Supabase project and provide the required project URL and publishable key using the configuration method already implemented in the application.

### Step 4: Configure Authentication

Configure:

- Email authentication.
- Google OAuth provider.
- Authorized redirect URLs.
- Cloudflare Turnstile, if enabled.

### Step 5: Configure Database & Storage

Apply the project's existing SQL schema and configure the required RLS policies, storage buckets, and permissions.

### Step 6: Run Application

Use the development server or local hosting method appropriate to the project structure.

Open the application in your browser.

## 🔑 9. Environment Configuration

Never commit secret credentials or private API keys to GitHub.

Example configuration template:

```env
SUPABASE_URL=your_supabase_project_url
SUPABASE_PUBLISHABLE_KEY=your_publishable_key
```

Use the exact variable names and configuration mechanism expected by the current application.

If any server-side integrations require additional credentials, configure them through the deployment platform's environment variables.

## 📂 10. Project Modules

| Module    | Description                                |
| --------- | ------------------------------------------ |
| Home      | Personalized social feed                   |
| Explore   | Discover users and content                 |
| Reels     | Short-form video experience                |
| Messages  | Communication interface                    |
| Alerts    | Notifications                              |
| Saved     | Bookmarked content                         |
| Profile   | User profiles and posts                    |
| Settings  | Account and privacy settings               |
| Stories   | Temporary social content                   |
| Dashboard | User and creator dashboard capabilities    |
| Admin     | Moderation and administrative capabilities |

## 📱 11. User Experience

SociagramX focuses on:

- Responsive web design.
- Consistent interface across application pages.
- Interactive social components.
- Smooth navigation.
- User-centric layouts.
- Performance-conscious data loading.
- Real application data instead of unnecessary demonstration content.

## 🔮 12. Future Enhancements

Potential future improvements include:

- Advanced AI-powered recommendations.
- More comprehensive creator analytics.
- Enhanced content moderation.
- Improved messaging capabilities.
- Advanced search and discovery.
- Progressive Web App support.
- Additional security and performance optimizations.

## 📸 13. Screenshots

Add your application screenshots in the repository and update the paths below.

```text
screenshots/
├── home.png
├── explore.png
├── reels.png
├── messages.png
├── profile.png
└── settings.png
```

Example:

```markdown
![SociagramX Home](screenshots/home.png)
```

## 🤝 14. Contributing

Contributions, suggestions, and improvements are welcome.

1. Fork the repository.
2. Create a feature branch.
3. Implement your changes.
4. Submit a pull request.

## 📄 15. License

Choose and add an appropriate open-source license before distributing the project. Until a license is added, all rights remain reserved by the copyright holder.

## 👨‍💻 16. Developer

**Developed by:** [YOUR_NAME]

**Project:** SociagramX

**Category:** Full-Stack Web Development / Social Networking

**Deployment:** Netlify

**Repository:** [GITHUB_REPOSITORY_URL]

---

\<p align="center">
&#x20; \<strong>SociagramX — Connect. Share. Discover. Experience.\</strong>
\</p>

\<p align="center">
&#x20; Built with innovation, creativity, and technology. ❤️
\</p>
