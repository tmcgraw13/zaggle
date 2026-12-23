# Character store setup

15 limited-edition characters, **one copy each across iPhone, Android and web**.
The store stays closed until the `character_store` flag is on.

| Collection | Character IDs |
|---|---|
| Deep Space | `starpilot` `lizard` `cargobot` `nebula` `smuggler` |
| High Fantasy | `archer` `blacksmith` `treant` `dragon` `king` |
| Funny Pages | `detective` `dj` `kite` `lemonade` `captain` |

Every store uses the product ID `com.tek19.zaggle.character.<id>`.

## Price and supply

The web price and supply are in `public.limited_characters` (`price_cents`,
`supply`). App prices are set per product in App Store Connect and the Play
Console: keep all three the same. The current price is **$1.00**.

## Stripe (web)

1. `pass insert zaggle/prod/stripe-secret-key`
2. Developers → Webhooks → add `https://<ref>.supabase.co/functions/v1/store/webhook/stripe`
   with `checkout.session.completed`, `charge.refunded` and `charge.dispute.closed`.

To test locally, put an `sk_test_...` key in `supabase/functions/.env`, restart
Supabase and pay with card `4242 4242 4242 4242`.

## Apple

1. Business → sign the **Paid Apps** agreement; add bank and tax details.
2. Create 15 **Non-Consumable** in-app purchases with the IDs above. Turn
   Family Sharing off. Submit them with the app version.
3. Users and Access → Integrations → **In-App Purchase** → generate a key:
   `pass insert -m zaggle/prod/apple-iap-key-p8`,
   `pass insert zaggle/prod/apple-iap-key-id`,
   `pass insert zaggle/prod/apple-iap-issuer-id`
4. App Information → App Store Server Notifications (Version 2), production and
   sandbox: `https://<ref>.supabase.co/functions/v1/store/webhook/apple`

## Google Play

1. Set up a payments profile, then create 15 **one-time products** with the IDs above.
2. Google Cloud: enable the Google Play Android Developer API and create a
   service account with a JSON key. Play Console → Users and permissions →
   invite it with **View financial data** and **Manage orders and subscriptions**.
   `pass insert -m zaggle/prod/google-play-service-account`
3. Monetization setup → Real-time developer notifications → a Pub/Sub topic with
   a push subscription to `https://<ref>.supabase.co/functions/v1/store/webhook/google`.
   Include voided purchases.

## Go live

```sh
make db-push-prod
make functions-deploy
make store-secrets-prod
```

The game server also needs `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Without them
it refuses every limited character. Then turn on `character_store`.

## How it behaves

- Buying puts the character on hold (10 minutes in the apps, 33 on the web).
- If a payment lands after the character sold, Stripe and Google purchases are
  refunded automatically. Apple only lets the customer ask, so the app sends
  them to reportaproblem.apple.com. Those rows stay `conflict` in
  `character_purchases` until Apple refunds them.
- A refund takes the character back and puts it on sale again.
- Test purchases (Apple sandbox, Play testers, Stripe test mode) last 24 hours
  and never use up the real copy, so App Review can't sell one out.
- Deleting an account doesn't put its characters back on sale. App purchases
  can be restored to a new account; web purchases can't.
