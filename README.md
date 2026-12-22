# CarAds — Car Buy & Rent Marketplace

[![CI](https://github.com/FadiAbdAlJawwad/CarAds/actions/workflows/ci.yml/badge.svg)](https://github.com/FadiAbdAlJawwad/CarAds/actions/workflows/ci.yml)
[![Flutter](https://img.shields.io/badge/Flutter-02569B?logo=flutter&logoColor=white)](https://flutter.dev)
[![Firebase](https://img.shields.io/badge/Firebase-039BE5?logo=firebase&logoColor=white)](https://firebase.google.com)
[![Stripe](https://img.shields.io/badge/Stripe-635BFF?logo=stripe&logoColor=white)](https://stripe.com)

A Flutter marketplace that connects customers with car showrooms. Customers browse, buy or rent cars; showroom owners list cars and manage incoming requests. The whole app is available in Arabic (right-to-left) and English.

## Screenshots

![CarAds customer app: home, explore, filters, car details and Stripe test-mode checkout](docs/screenshots/carads-customer.png)

![CarAds in Arabic (RTL): order history and showroom request review](docs/screenshots/carads-arabic-showroom.png)

> Screens use demo data; contact details are placeholders. Payments run in Stripe test mode.

## Features

| Area | What it does |
|---|---|
| Accounts | Two roles, customer and showroom owner, with Firebase Authentication; showroom owners upload a business licence |
| Explore | Browse listings with client-side filters and suggested ads |
| Buy and rent | Separate buy and rent flows; labels, pricing and checkout steps adapt to the chosen flow |
| Checkout | One checkout screen for both flows, paid with Stripe Payment Sheet |
| Showroom dashboard | Listed cars and incoming requests in real time from Cloud Firestore |
| Rental expiry | Rentals whose end date has passed are marked completed automatically while the dashboard is open (checked every 30 seconds) |
| Listings | Add a car ad with photos picked from the gallery or camera |
| Location | Current position and address through `geolocator` and `geocoding`, without the Google Maps SDK or a Maps API key |
| Notifications | Push notifications with Firebase Cloud Messaging and local notifications |
| Language | Arabic and English through ARB files and `flutter_localizations` |

## Tech stack

| Area | Tools |
|---|---|
| Framework | Flutter, Dart |
| State management | Provider |
| Backend | Firebase Auth, Cloud Firestore, Firebase Cloud Messaging |
| Payments | `flutter_stripe` (Payment Sheet) |
| Device | `image_picker`, `geolocator`, `geocoding`, `flutter_secure_storage`, `url_launcher` |
| Configuration | `flutter_dotenv` |
| Testing | `flutter_test`, `mocktail` |

## Architecture

The code is organised **by feature**. Each feature folder holds its own layers:

- `model/` — data classes and their Firestore mapping
- `logic/` — Provider classes (state) and services (Firestore and API calls)
- `view/` — screens and widgets

Code shared by several features lives in `core/` (services, theme, routes, constants) and `common/` (reusable widgets).

**Payments:** the app never holds a Stripe secret key. It asks a server endpoint to create the payment intent, receives only the client secret, and opens the Stripe Payment Sheet with it.

```text
lib/
├── common/            # Reusable widgets
├── core/              # Services (location, notifications, Stripe), theme, routes, constants
├── features/
│   ├── auth/          # Sign-in, sign-up, roles, licence upload
│   ├── home/          # Home screen
│   ├── explore/       # Browsing and filters
│   ├── add_ads/       # Create a car listing
│   ├── rental/        # Buy / rent checkout
│   ├── showroom/      # Owner dashboard and requests
│   ├── history/       # Past orders and rentals
│   ├── notifications/ # Notification list
│   ├── profile/       # User profile
│   └── nav_button_bar/# Bottom navigation
├── l10n/              # ARB files (ar, en)
└── main.dart
```

## Run locally

Requirements: Flutter (stable), a Firebase project, and the server endpoints listed below.

```bash
git clone https://github.com/FadiAbdAlJawwad/CarAds.git
cd CarAds
flutter pub get
```

1. Configure Firebase for your own project (`flutterfire configure`).
2. Create a `.env` file in the project root (it is git-ignored) with these keys:
   ```
   STRIPE_PUBLISHABLE_KEY=
   STRIPE_PAYMENT_URL=
   FCM_NOTIFICATION_URL=
   DRIVE_UPLOAD_URL=
   ```
3. Run the app:
   ```bash
   flutter run
   ```

## Tests

```bash
flutter test
```

Unit tests cover core models and utilities and the explore feature, using `mocktail`.

### Firestore Security Rules

`firestore.rules` limits every document to its owner or to the two parties of an order, and checks order amounts against the listing price. They cannot prove that a payment happened; that needs the server. The emulator tests run in CI. To run them locally (Node.js 24.12+ and JDK 25+):

```bash
cd firestore-tests
npm ci
npm test
```

## Roadmap

- Move rental expiry to the server or compute it when data is read, so it no longer depends on an open dashboard.
- Move the remaining Firestore calls out of the explore screens into services.
- Add a domain layer and repository interfaces between the Provider classes and Firestore.
- Widen test coverage to the checkout and showroom flows.

## Author

**Fadi Abd AlJawwad** — Flutter Developer
[GitHub](https://github.com/FadiAbdAlJawwad) · [LinkedIn](https://www.linkedin.com/in/fadiabdaljawwad/)
