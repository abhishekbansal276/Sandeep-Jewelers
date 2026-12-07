# Jewellery Store ERP

A multi-branch, cloud-based Jewellery ERP for billing, customer accounts, inventory, kitty schemes, girvi records, and custom orders. Built with Next.js 15, TypeScript, Tailwind CSS, and Firebase.

## 🚀 Features

### Core Modules
- **Dashboard** - Real-time sales, collections, outstanding, stock, and alerts
- **GST Billing & Rough Estimates** - Complete invoicing with split payments, tax calculations, PDF/print
- **Customer Master (CRM)** - Search, profiles, deduplication, complete transaction history
- **Udhari/Khata Ledger** - Credit tracking, due dates, reminders, WhatsApp integration
- **Inventory Management** - Product codes, HUID, weights, images (Google Drive), stock movements, branch transfers
- **Gold Rate Management** - Manual entry + automatic API framework (IBJA/MCX)
- **Kitty Schemes** - Configurable schemes, tokenized members, collections, maturity redemption
- **Girvi/Gold Pledge** - Pledge records, configurable interest methods, repayment tracking
- **Customer Orders** - Custom orders with design images, status workflow, bill conversion
- **Unified Payments** - Transaction search, receipts, reconciliation
- **Reports & Exports** - Branch/consolidated reports, PDF/Excel export, scheduled reports
- **Settings** - Branches, shop details, tax/GST, numbering series, integrations, backup

### Technical Features
- **Firebase Authentication** - Owner login with future role/branch access architecture
- **Cloud Firestore** - Branch-aware data model with security rules
- **Google Drive Integration** - Secure image/document storage via backend
- **Responsive Design** - Desktop-first with tablet/mobile support
- **Premium UI** - Ivory/cream surfaces, champagne/gold accents, charcoal typography
- **TypeScript** - Full type safety across the application

## 🛠 Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | Next.js 15 (App Router), React 19, TypeScript |
| Styling | Tailwind CSS 4 |
| Authentication | Firebase Authentication |
| Database | Cloud Firestore |
| Storage | Google Drive (via backend) |
| Forms | React Hook Form + Zod |
| Tables | TanStack Table |
| PDF Generation | jsPDF + jsPDF-AutoTable |
| Excel Export | SheetJS (xlsx) |
| Date Handling | date-fns |
| Notifications | react-hot-toast |
| Icons | Lucide React |

## 📦 Project Structure

```
src/
├── app/                    # Next.js App Router pages
│   ├── dashboard/          # Dashboard with stats and charts
│   ├── billing/            # GST Invoice & Rough Estimate
│   ├── customers/          # Customer Master & History
│   ├── udhari/             # Udhari/Khata Ledger
│   ├── inventory/          # Stock & Inventory Management
│   ├── gold-rates/         # Gold Rate Management
│   ├── kitty/              # Kitty Scheme Management
│   ├── girvi/              # Girvi/Gold Pledge
│   ├── orders/             # Customer Orders
│   ├── payments/           # Unified Payments
│   ├── reports/            # Reports & Exports
│   ├── settings/           # Settings & Configuration
│   └── login/              # Owner Login
├── components/
│   ├── layout/             # Sidebar, Header, MainLayout
│   └── ui/                 # Reusable UI components
├── context/
│   └── AuthContext.tsx     # Authentication state management
├── lib/
│   ├── firebase.ts         # Firebase client config
│   └── firebase-admin.ts   # Firebase Admin (server-side)
├── types/
│   └── index.ts            # TypeScript type definitions
├── utils/
│   ├── cn.ts               # Classname utility
│   └── format.ts           # Formatting utilities
└── hooks/                  # Custom React hooks
```

## 🚀 Getting Started

### Prerequisites
- Node.js 18+
- npm/yarn/pnpm
- Firebase project
- Google Cloud project (for Drive API)

### Installation

```bash
# Clone and install dependencies
cd jewellery-erp
npm install

# Copy environment template
cp .env.example .env.local
```

### Environment Variables

Edit `.env.local` with your credentials:

```env
# Firebase Client Config (Pre-configured for Sandeep Jewellers)
NEXT_PUBLIC_FIREBASE_API_KEY=AIzaSyBP8EPz4jNVBITC3o_5W-LTzvS3hTR1TcQ
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=sandeep-jwellery.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=sandeep-jwellery
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=sandeep-jwellery.firebasestorage.app
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=66459262527
NEXT_PUBLIC_FIREBASE_APP_ID=1:66459262527:web:48b214ff523973c5d6e28a
NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID=G-F0Z1F9RKY1

# Firebase Admin (Server-side only - DO NOT commit to git)
FIREBASE_ADMIN_PROJECT_ID=sandeep-jwellery
FIREBASE_ADMIN_CLIENT_EMAIL=firebase-adminsdk-xxxxx@sandeep-jwellery.iam.gserviceaccount.com
FIREBASE_ADMIN_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nYOUR_PRIVATE_KEY\n-----END PRIVATE KEY-----\n"
FIREBASE_ADMIN_STORAGE_BUCKET=sandeep-jwellery.firebasestorage.app

# Google Drive Integration
GOOGLE_DRIVE_CLIENT_ID=your_drive_client_id
GOOGLE_DRIVE_CLIENT_SECRET=your_drive_client_secret
GOOGLE_DRIVE_REFRESH_TOKEN=your_drive_refresh_token
GOOGLE_DRIVE_FOLDER_ID=your_root_folder_id

# Gold Rate API (Optional)
GOLD_RATE_API_URL=https://api.example.com/gold-rates
GOLD_RATE_API_KEY=your_gold_rate_api_key

# App Config
NEXT_PUBLIC_APP_URL=http://localhost:3000
NEXT_PUBLIC_APP_NAME="Sandeep Jewellers ERP"
```

### Firebase Setup (Quick Start)

**Your Firebase project is already configured** (`sandeep-jwellery`). You just need to:

1. **Enable Authentication** in Firebase Console:
   - Go to Authentication → Sign-in method → Enable "Email/Password"

2. **Create Firestore Database**:
   - Go to Firestore Database → Create database → Start in production mode
   - Select region: `asia-south1` (Mumbai) for best performance

3. **Deploy Security Rules**:
   ```bash
   firebase deploy --only firestore:rules
   ```

4. **Setup Demo Data** (one-time):
   ```bash
   # Install dependencies
   npm install
   
   # Create owner user + populate all collections with demo data
   npm run setup:all
   ```
   This will:
   - Create owner user: `owner@sandeepjewellers.com` / `Sandeep@2024!`
   - Populate all collections with realistic demo data

### Alternative: Manual Setup

If you prefer manual control:
```bash
# Step 1: Create auth user only
npm run setup:auth

# Step 2: Populate Firestore (after getting the UID from step 1)
npm run setup:firestore
```

### Google Drive Setup (Optional - for images)

1. Create a Google Cloud project
2. Enable Google Drive API
3. Create OAuth 2.0 credentials
4. Set up a service account with Drive access
5. Create a root folder for the app and share with service account
6. Get refresh token using OAuth playground

### Development

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

Open [http://localhost:3000](http://localhost:3000)

### Production Build

```bash
npm run build
npm start
```

## 🔐 Security Rules

The Firestore security rules (`firestore.rules`) implement:
- Branch-scoped access control
- Owner-only writes for financial data
- Immutable finalized documents (bills, stock movements, payments)
- Append-only ledger entries
- Role-based access (owner, manager, accountant, sales, inventory, collection)

## 📱 Key Workflows

### Creating a GST Invoice
1. Navigate to **Billing** → Select **GST Invoice**
2. Search/add customer by mobile
3. Add items by product code or manual entry
4. Configure making charges, discounts, other charges
5. Add split payments (cash, UPI, card, credit)
6. Finalize and print/PDF/WhatsApp

### Recording Udhari Payment
1. Go to **Udhari/Khata** → **Due Dates** tab
2. Find overdue/upcoming entries
3. Click **Remind** to open WhatsApp with pre-filled message
4. Record payment with allocation against bills

### Managing Inventory
1. **Inventory** → Add products with codes, HUID, weights, images
2. Images upload to Google Drive automatically
3. Stock movements tracked on every sale/transfer
4. Branch transfers with dispatch/receive workflow

### Running Kitty Collections
1. **Kitty** → Select scheme → **Members** tab
2. Click **Collect** on member row
3. Enter amount, method, reference
4. Auto-updates member ledger and scheme totals

### Processing Girvi Interest
1. **Girvi** → **Due Dates** tab
2. View outstanding interest per record
3. Click **Collect Interest** or **Collect Principal**
4. Auto-calculates based on configured interest method

## 🎨 UI/UX Design System

### Colors
- **Background**: Ivory (`#FFFFF0`)
- **Surface**: Cream (`#FFFDD0`)
- **Accent**: Champagne (`#F7E7CE`)
- **Primary**: Antique Gold (`#C5A052`)
- **Primary Hover**: Gold (`#D4A843`)
- **Text**: Charcoal (`#2D2D2D`)
- **Muted**: Warm Gray (`#E8E4DD`)
- **Border**: Light Border (`#E0DAC8`)

### Typography
- **Headings**: Playfair Display (serif, elegant)
- **Body**: Inter (sans-serif, readable)

### Components
- Cards with soft shadows
- Rounded buttons (primary, secondary, outline, ghost)
- Accessible form inputs with focus states
- Status badges (success, warning, error, info, primary)
- Responsive tables with sticky headers

## 📊 Reports Available

| Report | Description |
|--------|-------------|
| Sales | Daily/monthly, GST vs estimate, payment modes |
| GST | Invoice register, taxable value, tax breakup |
| Udhari | Customer outstanding, ageing, due dates |
| Payments | By date, branch, method, type, reference |
| Inventory | Branch, category, purity, weights, value |
| Kitty | Scheme, member, installment, collection, redemption |
| Girvi | Active/overdue pledges, principal, interest |
| Orders | Status, karigar, dates, advances, balances |
| Branch Summary | Sales, collections, outstanding, stock |
| Daily Closing | Cash/UPI/card/bank, credit sales, reconciliation |

## 🔧 Configuration

### Adding Branches
Settings → Branches → Add Branch
- Configure GSTIN, invoice prefixes, address
- Each branch maintains independent numbering

### Tax Rates
Settings → Tax & GST
- Configure CGST/SGST/IGST per category
- HSN codes for gold, silver, diamond, making
- Place of supply (state code)

### Numbering Series
Settings → Numbering Series
- GST Invoice, Rough Estimate, Order, Kitty Token, Girvi, Payment
- Branch-level sequences

### Auto Gold Rates
Settings → Integrations → Gold Rate API
- Provider: IBJA, MCX, or Custom
- Refresh interval and fetch time
- Auto-activate or draft for review

## 📝 Development Phases (Per PRD)

| Phase | Deliverables |
|-------|--------------|
| 1. Foundation | Project setup, Firebase Auth, Firestore structure, branch model, owner dashboard, settings, customer master |
| 2. Billing & Khata | GST bills, rough estimates, calculations, PDF/print, split tenders, customer ledger, due dates, reminders |
| 3. Inventory & Rates | Product codes, photos/Drive, HUID, karigars, stock movements, branch transfer, gold-rate framework |
| 4. Kitty | Scheme configuration, tokenized members, installment tracking, collections, maturity, redemption |
| 5. Girvi | Pledge records, item photos, per-record interest, repayment ledger, receipts, due reminders |
| 6. Orders | Custom order capture, images, karigar assignment, status tracking, delivery reminders, bill conversion |
| 7. Reports & Launch | Branch/consolidated reports, exports, security review, data migration, backup/restore, UAT, deployment |

## 🚢 Deployment

### Vercel (Recommended)
1. Connect GitHub repository to Vercel
2. Add environment variables in Vercel dashboard
3. Deploy automatically on push to main

### Firebase Hosting
```bash
npm run build
firebase deploy --only hosting
```

### Docker
```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --production
COPY . .
RUN npm run build
EXPOSE 3000
CMD ["npm", "start"]
```

## 🔒 Security Considerations

- All financial operations validated server-side
- Firestore rules deny by default
- Service account keys never in frontend bundle
- Google Drive accessed via backend only
- Audit logs for all financial actions
- HTTPS enforced in production
- App Check recommended for production

## 📄 License

Proprietary - For product planning, design, development, testing and deployment only.

## 🤝 Support

For issues and feature requests, refer to the project documentation or contact the development team.

---

**Version**: 1.0 | **Date**: 06 December 2026 | **Market**: India | **Currency**: INR (₹)