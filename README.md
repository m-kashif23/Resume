# Rizurf Hiring

Rizurf Hiring is an internship recruitment workspace. Applicants submit PDF or Word resumes at **/apply**. Recruiters review resumes and record decisions from a candidate’s page or by voice or typed note. Saying **shortlist**, **approve**, **hold** or **reject** selects the corresponding decision for the recruiter to confirm.

The workspace navigation has **Home** and **Candidates**. Resumes arrive only through the application form; there is no recruiter upload page (`/upload` redirects to Candidates). A new application shows as **Needs review**: open it, choose **Review resume**, use **Read resume** to fill and correct the details from the file, and save it to add the candidate to the pipeline.

## Run locally

Install Node.js 24 LTS or a supported Node.js 22 release at or above 22.13. Then run these commands from the project directory.

~~~powershell
npm ci
Copy-Item .env.example .env.local
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
~~~

Put the generated secret in NEXTAUTH_SECRET. Keep .env.local private. Add OPENAI_API_KEY from an OpenAI API project with access to GPT-4o mini, GPT-4o, and the transcription model. Complete the Google setup below, then run the seed and development server.

~~~powershell
npm run seed
npm run dev
~~~

Open [Rizurf Hiring on localhost](http://localhost:3000) and continue with an approved Google account. The local URL must use the same hostname as NEXTAUTH_URL and the registered Google callback.

## Connect Google sign-in and admin storage

1. In Google Cloud, create or select a project and enable **Google Drive API** and **Google Sheets API**. Set up the OAuth consent screen. Use an External audience for personal Gmail accounts. While the app is in Testing, add the admin as a test user for Drive authorization. [Drive API setup](https://developers.google.com/workspace/drive/api/quickstart/nodejs)
2. In Google Auth Platform, create a **Web application** OAuth client. Add both local authorized redirect URIs below. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local. [Google OAuth web server setup](https://developers.google.com/identity/protocols/oauth2/web-server)

   ~~~text
   http://localhost:3000/api/auth/callback/google
   http://localhost:53682/oauth2/callback
   ~~~

3. Set ADMIN_EMAIL to the verified Google account that will own the files and spreadsheet. The owner can grant or remove recruiter access under **Manage Access** in the account menu. An existing ALLOWED_EMAILS list is imported when the Team access tab is created. The app checks the verified email at sign-in and the saved permissions on protected requests.
4. Run the admin authorization command. Open the link it prints, choose the account named in ADMIN_EMAIL, and approve access to the Drive files Rizurf Hiring uses, including its index spreadsheet. The loopback callback checks the account and saves ADMIN_GOOGLE_REFRESH_TOKEN to .env.local without printing the token. [Drive file scope](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)

   ~~~powershell
   npm run google:token
   ~~~

5. For ongoing use, review the Google OAuth app’s publishing and verification requirements for its Drive scopes. Google usually expires refresh tokens after seven days while an External app remains in Testing. If the authorization expires or is revoked, repeat the previous step and replace the token where the app runs. [Google refresh token expiration](https://developers.google.com/identity/protocols/oauth2#expiration) · [Drive API scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)

Recruiters grant Google sign-in access for their identity. After receiving access in Rizurf, they can sign in with that verified Google address. Google's Testing list applies to the separate admin Drive authorization. Recruiters can review files, record dates and feedback, and make hiring decisions. [Google OAuth app states](https://developers.google.com/identity/protocols/oauth2/production-readiness/overview)

## Deploy to Vercel

1. Push the project to your Git repository and import it into Vercel as a Next.js project. Choose Node.js 24.x and keep Fluid Compute enabled. [Vercel’s Node.js settings](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) · [Function duration](https://vercel.com/docs/functions/configuring-functions/duration)
2. Add the production callback, for example **https://your-domain.example/api/auth/callback/google**, to the Google OAuth client. Use a stable domain for each environment that needs Google sign-in.
3. Add the variables from [.env.example](.env.example) to Vercel’s project settings. Set NEXTAUTH_URL to the deployed origin and use the same Google OAuth client that issued the admin refresh token. Use a fresh, stable NEXTAUTH_SECRET for production.
4. Deploy. Run the seed from a trusted machine against the same admin account, or let the workspace initialize when the first approved user opens it. Sign in as a team member as well as the admin to confirm both access levels.

The browser sends at most 2 MiB per upload request. The server forwards each chunk to an admin Drive resumable session, so 10 MB resumes fit within Vercel’s per-request limit. The server reads at most three resumes at once. [Vercel payload limit](https://vercel.com/kb/guide/how-to-bypass-vercel-body-size-limit-serverless-functions) · [Google Drive resumable uploads](https://developers.google.com/workspace/drive/api/guides/manage-uploads#perform-a-resumable-upload)

## Where files and records go

Share **/apply** with applicants. They can submit a PDF or DOCX resume up to 10 MB without signing in. Rizurf stores the file in the admin Drive and lists the application under **Needs review** with the requested role and dates. Recruiters sign in with Google to review files or shortlist applicants. When a recruiter clicks **Read resume** on an application, the name, email and phone number found in the resume replace what the applicant typed (fixing typos), while the applied-for position and dates stay as submitted. The review shows what the applicant originally entered so a recruiter can change it back before saving. For a saved candidate, **Edit** has **Open resume** to check the file and **Read resume** to refill the name, email, phone, education, skills and summary from it when they were filled in wrongly; the position, dates, notes and status are left as they are, and nothing changes until the recruiter saves.

~~~text
Rizurf Hiring/
├── Intake/                         # Uploaded drafts and recordings awaiting review
├── Resumes/
│   └── Candidate Name - Position/
│       ├── original-filename.pdf
│       └── voice-notes/
│           └── yyyy-mm-dd_hh-mm.webm
└── Rizurf Hiring Index             # Candidates, Voice notes, Team access, Hiring decisions
~~~

- The seed can run again to find the existing folders and add missing index headers. A resume gets a Needs review row as soon as its upload completes. A failed read keeps the resume in Intake, where it can be retried or reviewed manually.
- A saved resume moves to the candidate folder with its original filename. Updating a duplicate preserves the existing candidate’s status and voice history. Resume versions remain in that candidate’s folder until the admin deletes the record.
- A saved recording moves to the candidate’s voice-notes folder. iOS Safari recordings can use MP4. Typed notes are added to the same history. The app uses APP_TIMEZONE for dates and recording filenames.
- Each new hiring decision records the recruiter, decision, and time. Changes to team access are saved in the same spreadsheet and removing a team member preserves their candidate records and decision history.
- Admin deletion moves candidate files and their folder to Drive Trash and removes the index rows. Files in Intake from abandoned recordings can be removed from Drive by the admin.
- The PWA can be installed on a supported browser. On iPhone, use Safari’s Add to Home Screen. Accessing candidate records and processing notes requires a connection.

## Verify the app

The browser suite uses a real Next.js production build and Chromium MediaRecorder with a fixture microphone and simulated Google and OpenAI responses. It verifies verified-email sign-in, access grants and revocation, Drive and Sheets writes, hiring decisions, public applications and private files, responsive layouts, exports, and the typed fallback.

~~~powershell
npm run typecheck
npm run build
npm test
~~~

The suite uses installed Google Chrome. To use another Playwright-supported Chromium channel, set RIZURF_TEST_BROWSER. Test data comes from the test suite and runs independently of external accounts.

Once the live environment is connected, submit three non-sensitive sample applications at **/apply**, one of them for Nur Aisyah. Review and save each one from its candidate page. Record “Shortlist Nur Aisyah, Data Science intern, starting 12 January 2027 for six months, strong Python and Power BI.” Verify that the form keeps the resume email and summary, fills the spoken position and notes, and resolves the dates to **2027-01-12** and **2027-07-11**. Save the shortlist, then open the admin Drive folder and inspect the candidate row and recording. Repeat microphone playback on iOS Safari and Android Chrome.
