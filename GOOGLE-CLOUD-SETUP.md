# Google Cloud setup (one time, done by SK)

This sets up "Sign in with Google" for Marketplace Tracker. You do it once in **your**
Google account. After that, anyone you allow signs in with **their own** Google account
and gets **their own** sheet in their own Drive. Nobody else needs to touch Google Cloud.

- No credit card or billing needed. Nothing here can cost money.
- No API key needed. Maps use free OpenStreetMap services.
- Takes about 10 minutes.

## 1. Make a project
1. Go to https://console.cloud.google.com and sign in.
2. Click the project picker at the top, then **New project**.
3. Name it `Marketplace Tracker`, then click **Create**. Make sure it's selected at the top.

## 2. Turn on the two Google services the app uses
1. Go to **APIs & Services > Library**.
2. Search **Google Sheets API**, open it, click **Enable**.
3. Go back to the Library, search **Google Drive API**, open it, click **Enable**.

## 3. Set up the sign-in screen
1. Go to **Google Auth Platform** (in older menus: **APIs & Services > OAuth consent screen**). Click **Get started** if asked.
2. **App information:** App name `Marketplace Tracker`. User support email: yours.
3. **Audience:** choose **External**.
4. **Contact information:** your email. Agree to the policy and click **Create**.
5. Open **Data Access** > **Add or remove scopes**. Tick these four, then **Update** and **Save**:
   - `.../auth/drive.file` ("See, edit, create and delete only the specific Google Drive files you use with this app")
   - `openid`
   - `.../auth/userinfo.email`
   - `.../auth/userinfo.profile`

   These are all "non-sensitive", so Google doesn't need to review the app.
6. Open **Audience**. Leave the status on **Testing** (don't click Publish app).
   Under **Test users**, click **Add users**, add the Gmail address of each person who will use
   the app (yours and theirs), then **Save**.
   - Only people on this list can sign in (up to 100). Add more anytime.
   - The first time each person signs in, Google shows "Google hasn't verified this app".
     They tap **Continue**. The app's help page explains this.
   - Testing mode's 7-day limit applies only to long-lived sign-ins, which this app doesn't use.
     Its sign-in lasts about an hour and renews with one tap.
   - Why not publish: Google's Branding page would then require a home page, a privacy policy
     page and a verified domain. That's not worth it for a family tool.

## 4. Make the sign-in "client"
1. Open **Clients** (or **APIs & Services > Credentials > Create credentials > OAuth client ID**).
2. Click **Create client**. Application type: **Web application**. Name: `Marketplace Tracker web`.
3. Under **Authorized JavaScript origins**, add both:
   - `https://keithsmcorp.github.io`
   - `http://localhost:8740`
4. Leave "Authorized redirect URIs" empty. Click **Create**.
5. Copy the **Client ID** (ends in `.apps.googleusercontent.com`).
   - This ID is not a secret. It's meant to be in the web page.
   - If a **Client secret** is shown, ignore it. The app doesn't use it.

## 5. Give the Client ID to Claude
Paste it into the chat, or put it in `web/config.js` yourself:

```js
googleClientId: "1234567890-abc123.apps.googleusercontent.com",
```

## What people see when they sign in
1. They tap **Sign in with Google** and pick their account.
2. Google asks to let Marketplace Tracker "see, edit, create and delete only the specific Google
   Drive files you use with this app". They tap **Continue** (or **Allow**).
3. The app makes a sheet called **Marketplace Tracker** in their Drive. It can't see anything else.

Sign-ins last about an hour. After that, the app shows a **Reconnect** button: one tap, no password.
