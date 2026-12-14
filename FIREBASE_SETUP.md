# Firebase setup

The dashboard uses Firebase Authentication for team sign-in and Cloud Firestore
for the shared transaction ledger and budget. The Firebase web configuration in
`firebase.js` identifies the project; it is not a service-account credential.
Firestore's persistent browser cache stores previously loaded data in IndexedDB
and queues writes while offline so they can sync when the connection returns.
The installed service worker also caches the app shell and build assets so the
site can reopen without a network connection.

## One-time Firebase Console setup

1. In Firebase Console, open the `departmental-dashboard-710ca` project.
2. Open **Authentication → Sign-in method** and enable **Email/Password**.
3. Open **Authentication → Users** and add an account for each team member.
4. Open **Firestore Database** and create a database if one does not exist.
5. In **Firestore Database → Data**, create a collection named
   `authorizedUsers`. For each team member, create a document whose document ID
   is that user's **UID** from Authentication → Users. The document can contain
   a field such as `active: true`; its existence is what grants team access.
6. In **Firestore Database → Rules**, replace the rules with the contents of
   this project's `firestore.rules` file and publish them.

Do not use public test-mode rules for financial data. An account must be
authenticated and have its UID in `authorizedUsers` to read or change shared
records. The app has no sign-up form, but the UID allowlist is the actual access
control, so an unapproved account cannot access the ledger.

## Run the dashboard

From the project directory in the VS Code PowerShell terminal, run:

```powershell
npm.cmd run dev
```

Open the local URL printed by Vite, then sign in with one of the accounts added
in Firebase Console. The dashboard shares its ledger and budget with all
authenticated team members.

The example rows in the HTML are display-only and are not imported. A new
Firestore database will show an empty ledger; the budget starts at ₦1,500,000
until a team member changes and saves it.

Offline access requires signing in and loading the dashboard at least once while
online, allowing the service worker to install and the dashboard data to be
cached. Firebase cannot verify a first-time sign-in offline. On this browser and
device, the saved session is restored locally and cached records remain available;
avoid shared or public computers. Offline changes appear locally and sync when
this browser reconnects. A successful local write is queued, not proof that the
server has accepted it; permission or validation failures are reported if sync
is rejected.

To verify offline operation, deploy the latest Hosting build, open the deployed
site while online, sign in, and wait for the footer to say **offline app ready**.
Load the ledger, then use the browser's developer tools to switch the network
to offline and reload the page. Confirm the saved session and cached records
appear; add a test transaction, reconnect, and confirm it syncs. Do not sign out
while offline, since a fresh sign-in must be verified by Firebase online.

To check the production build and dependency advisories, run:

```powershell
npm.cmd run build
npm.cmd audit
```

## Deploy to Firebase Hosting

The project is configured to build the Vite site into `dist` and deploy that
folder together with `firestore.rules`. From the project directory, run each
command in the VS Code PowerShell terminal. Do not type the `$` shown in some
Firebase instructions; it represents the prompt, not part of the command.

```powershell
npm.cmd install --global firebase-tools
firebase.cmd login
npm.cmd run build
firebase.cmd deploy
```

If PowerShell cannot find `firebase.cmd`, close and reopen the terminal after
installing the CLI, or run `firebase login` and `firebase deploy` in Command
Prompt. The first login opens a browser for Google authorization. Confirm the
project shown is `departmental-dashboard-710ca` before deploying.

After deployment, Firebase prints the Hosting URL. This project's expected URL
is <https://departmental-dashboard-710ca.web.app/>.

The Firebase web API key is intended to be present in client-side code. Do not
add a Firebase service-account key or other server credentials to this app.
