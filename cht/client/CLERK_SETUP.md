Clerk setup

This app includes Clerk for user authentication. To enable Clerk locally:

- Sign up at https://clerk.com and create an application.
- Copy the Publishable Key into `client/.env` as `REACT_APP_CLERK_PUBLISHABLE_KEY`.
- Copy the Secret Key into `server/.env` as `CLERK_SECRET_KEY`.
- Start the server and client:

```powershell
cd server ; npm install ; npm run dev
cd ../client ; npm install ; npm start
```

The login page uses Clerk's `SignIn` component. After signing in the client stores a token as `clerk:<sessionId>` and the server verifies sessions against Clerk's API.
