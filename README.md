# StockLedger

Multi-shop inventory and sales management system.

## Features
- Multiple shops and branches
- Products, stock levels, stock adjustments
- Stock transfers between shops
- Sales invoices, draft invoices, due collection
- Customers and suppliers, with payments
- Staff accounts and invitations
- Cash accounts, expenses, vouchers, ledger
- Reports and charts
- Excel product import
- 3D product viewer
- English and Bengali interface

## Tech
React, Vite, TypeScript, Tailwind, Firebase (Auth and Firestore)

## Setup

### 1. Install
1. Install Bun from bun.sh
2. Run `bun install`

### 2. Create your own Firebase project
1. Go to console.firebase.google.com and create a project.
2. Add a Web app and copy its config values.
3. In Authentication, turn on the Google sign-in method.
4. In Firestore Database, create a database.

### 3. Add your config
1. Copy `firebase-applet-config.example.json` to `firebase-applet-config.json`.
2. Fill in your own values. Use your own database id, or `(default)`.

### 4. Set yourself as admin
1. Open `firestore.rules`.
2. Find the line with `request.auth.token.email ==`.
3. Replace the email there with your own email.
4. Publish the rules in Firebase Console, under Firestore, then Rules.

### 5. Run
1. Copy `.env.example` to `.env` and fill it in.
2. Run `bun run dev`
3. Open http://localhost:3000

## Build
Run `bun run build`. The output is in the `dist` folder.

## Security
- Never commit a real `.env` file or secret keys.
- Always publish your own Firestore rules before going live.
- Read `security_spec.md` for the data rules.

## License
Add your license here.
