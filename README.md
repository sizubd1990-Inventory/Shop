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
1. Install Bun from bun.sh
2. Run `bun install`
3. Create your own Firebase project
4. Turn on Google sign-in in Firebase Authentication
5. Create a Firestore database
6. Put your Firebase keys in `firebase-applet-config.json`
7. Publish `firestore.rules` to your database
8. Copy `.env.example` to `.env` and fill it in
9. Run `bun run dev`
10. Open http://localhost:3000

## Build
Run `bun run build`. The output is in the `dist` folder.

## Security
Never commit a real `.env` file or secret keys.
Read `security_spec.md` before going live.

## License
Add your license here.
