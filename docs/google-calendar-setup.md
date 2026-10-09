# Connecting Google Calendar to Darkroom Ledger

This is a one-time setup for a personal Gmail account. It takes about 15 minutes. You create a small "app" in Google Cloud so that Darkroom Ledger is allowed to read and write your calendar. Nothing is published to the public and it costs nothing.

What you get once it is connected:

- **Calendar -> app.** Entries in your Google Calendar coloured **Banana** (a freelance shoot) or **Tomato** (your own project) show up under **Calendar inbox**. Tap **Add** and the job or booking form opens already filled in.
- **App -> calendar.** When you save a freelance job or a booking, its Google Calendar entry is created or updated, in Banana (freelance) or Tomato (own project).

You can change which colour means what in **Settings -> Google Calendar**.

---

## 1. Create a Google Cloud project

1. Go to <https://console.cloud.google.com/> and sign in with the Gmail account that owns the calendar.
2. Accept the terms if Google asks.
3. At the top left, click the project picker (next to the "Google Cloud" logo) and press **New project**.
4. Project name: `Darkroom Ledger`. Leave "Organization" and "Location" as they are. Press **Create**.
5. Wait a few seconds, then make sure `Darkroom Ledger` is the selected project in the project picker.

## 2. Turn on the Google Calendar API

1. Open the menu (three lines, top left) -> **APIs & Services** -> **Library**.
2. Search for **Google Calendar API** and open it.
3. Press **Enable**.

## 3. Set up the OAuth consent screen

1. Menu -> **APIs & Services** -> **OAuth consent screen**. (In newer consoles this is called **Google Auth Platform**; press **Get started**.)
2. **App information**
   - App name: `Darkroom Ledger`
   - User support email: your Gmail address
3. **Audience**: choose **External**.
4. **Contact information**: your Gmail address. Accept the policy and press **Create** / **Save and continue**.
5. **Scopes** (Data Access): press **Add or remove scopes** and tick these, then **Update** and **Save**:
   - `openid`
   - `.../auth/userinfo.email` (shown as "See your primary Google Account email address")
   - `https://www.googleapis.com/auth/calendar.events` ("View and edit events on all your calendars")
   - `https://www.googleapis.com/auth/calendar.calendarlist.readonly` ("See the list of Google calendars you're subscribed to")

   If you cannot find a scope in the list, paste it into the "Manually add scopes" box at the bottom of the panel.
6. **Test users**: press **Add users**, enter your own Gmail address, **Save**.

> Why these scopes: `calendar.events` is the smallest permission that can read and write events. `calendar.calendarlist.readonly` is only used to show the list of your calendars in Settings. The app never asks to manage your calendar settings or sharing.

## 4. Publish the app ("In production")  -  important

On the OAuth consent screen (Google Auth Platform -> **Audience**), you will see **Publishing status: Testing**.

**Press "Publish app" and confirm, so the status becomes "In production".**

Why: for an External app that stays in *Testing*, Google automatically expires the sign-in after **7 days**, and you would have to reconnect every week. Once it is *In production* the connection keeps working.

Because the app is not verified by Google, you will see a warning screen the first time you connect. That is expected for a personal app that only you use; you do **not** need to submit it for verification. When it appears:

1. Press **Advanced** (small link at the bottom left).
2. Press **Go to Darkroom Ledger (unsafe)**.
3. Tick the permissions and press **Continue**.

## 5. Create the OAuth client

1. Menu -> **APIs & Services** -> **Credentials** (or Google Auth Platform -> **Clients**).
2. Press **Create credentials** -> **OAuth client ID** (or **Create client**).
3. Application type: **Web application**. Name: `Darkroom Ledger web`.
4. Under **Authorised redirect URIs** press **Add URI** and add both of these, exactly as written (no trailing slash):
   - `https://darkroom-ledger.vercel.app/api/google/callback`
   - `http://localhost:3100/api/google/callback`
5. Leave "Authorised JavaScript origins" empty. Press **Create**.
6. A box shows your **Client ID** and **Client secret**. Copy both (you can also download the JSON). Treat the secret like a password.

If you later use a different web address for the app (a custom domain), add `https://your-domain/api/google/callback` here too, and set `APP_URL` (see below).

## 6. Add the keys to Vercel

1. Open your project on <https://vercel.com/> -> **Settings** -> **Environment Variables**.
2. Add two variables, tick **Production** (and Preview if you use it), and save:

   | Name | Value |
   | --- | --- |
   | `GOOGLE_CLIENT_ID` | the Client ID from step 5 (ends in `.apps.googleusercontent.com`) |
   | `GOOGLE_CLIENT_SECRET` | the Client secret from step 5 |

3. Optional: `APP_URL` = `https://darkroom-ledger.vercel.app` if you use a custom domain or if Google reports a "redirect_uri_mismatch" error. By default the app works out its own address from the request.
4. Optional: `GOOGLE_TOKEN_KEY` = a long random string, used to encrypt the saved Google sign-in. If you do not set it, the key is derived from `AUTH_SECRET`. (If you ever change `AUTH_SECRET` or this key, just press Reconnect in Settings.)
5. **Redeploy** (Deployments -> the latest one -> ... -> **Redeploy**) so the new variables take effect.

For local development put the same two variables in `.env.local`.

> **The demo site must NOT get these variables.** Without them the Google Calendar card is hidden and nothing about Google is reachable. Never connect the demo to a real calendar.

## 7. Connect

1. Open Darkroom Ledger -> **Settings** -> **Google Calendar** -> **Connect Google Calendar**.
2. Choose your Gmail account. Pass the "Google hasn't verified this app" screen with **Advanced -> Go to Darkroom Ledger (unsafe)**.
3. Tick the permissions and **Continue**. You land back in Settings, showing your email.
4. Choose which calendars to watch (default: your main calendar) and check the colour meanings (default: Banana = freelance, Tomato = own project). Press **Save**.
5. Open **Calendar inbox** from Home or Bookings.

## Good to know

- **Disconnecting** (Settings -> Google Calendar -> Disconnect) revokes the permission at Google and deletes the saved sign-in from the app. Your jobs, bookings and calendar entries are not changed.
- If Google ever stops accepting the saved sign-in (you removed the app under *Google Account -> Security -> Third-party access*, or the app was still in Testing), the app shows a **reconnect** banner. Saving jobs and bookings keeps working; only calendar syncing pauses.
- The saved Google sign-in is encrypted in the database and is never included in backups or CSV exports.
- Entries in a calendar's default colour (no colour picked) are ignored, so only the colours you map are offered.
- "Look back" in Settings controls how many past days the inbox scans (0 = from today onwards, up to 365).
