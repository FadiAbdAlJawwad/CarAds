# CarAds API (Google Apps Script)

One web app that replaces the three earlier, unauthenticated scripts (payment, notification, image upload). `Code.gs` rejects every request without a valid Firebase ID token, computes amounts from Firestore, and confirms payments with Stripe.

| Action | Input | What the server decides |
|---|---|---|
| `createPayment` | `orderId` | Order ownership, amount, currency |
| `confirmPayment` | `orderId` | Whether Stripe received the exact amount; then marks the order as paid and creates the seller's request |
| `notify` | `userId`, `title`, `body`, `bookingId`, `type` | Whether both users share the order; the recipient's FCM token |
| `uploadImage` | `image` (Base64) | Type (from the content), size, file name, folder |

All requests are `POST` with JSON: `{ "action": "...", "idToken": "...", ... }`. Apps Script always answers with HTTP 200, so the result is in the body: `{ "status": "success", ... }` or `{ "status": "error", "message": "<code>" }`.

## Deploy

Use the existing notification script if it is linked to the Google Cloud project `car-ads-a3d2e` (**Project Settings > Google Cloud Platform (GCP) Project**). Otherwise link it there first; Firestore and FCM calls run in that project.

1. In **Project Settings**, turn on **Show "appsscript.json" manifest file in editor**.
2. In the editor, replace the content of `appsscript.json` and the code file with the files of this folder. Delete the other code files of the project.
3. In **Project Settings > Script Properties**, add:

   | Property | Value |
   |---|---|
   | `STRIPE_SECRET_KEY` | Stripe Dashboard > Developers > API keys (test mode) |
   | `FIREBASE_WEB_API_KEY` | `apiKey` of `web` in `lib/firebase_options.dart` |
   | `DRIVE_FOLDER_ID` | The ID at the end of the Drive folder's URL |

4. Run `installTrigger` once from the editor and accept the permissions. It runs `reconcilePayments` every 15 minutes.
5. **Deploy > New deployment > Web app**: execute as **Me**, access **Anyone**. "Anyone" is required because the app has no Google session; the ID token is what protects the endpoint.
6. Put the `/exec` URL in the app's `.env` as `API_URL`.
7. Publish `firestore.rules`. The rules and the server belong together: clients can no longer create `rent_requests`.
8. **Archive every older deployment** of the three scripts (**Deploy > Manage deployments**). They stay reachable without authentication until then, and two of their URLs are in the public Git history.
9. Roll the Stripe secret key that was written in the old script, and save the new one in Script Properties.

For later changes, use **Manage deployments > Edit > New version**, which keeps the URL.

If the OAuth consent screen of the project is in **Testing** status, Google expires the authorization after seven days, and the server stops until it is granted again.

## Check

```bash
curl -L "$API_URL" -H 'Content-Type: application/json' -d '{"action":"createPayment","orderId":"x"}'
# {"status":"error","message":"unauthenticated"}
```

## Known limits

- The rate limit uses `CacheService`, so it is best effort. Rejected requests still count against the daily Apps Script quotas.
- `reconcilePayments` reads 100 unpaid orders per run.
- Uploaded images are readable by anyone who has the link, including licence images.
- A listing is not marked as sold after a purchase.

## Tests

`firestore-tests/server.test.js` runs `Code.gs` in Node.js against the Firestore emulator, with Firebase Auth, Stripe, FCM and Drive faked. See the main README.
