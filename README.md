# 365 Days Salon — Full-Stack Luxury Salon Website

**Tagline:** *Your Beauty, Our Everyday Passion.*

A complete, responsive, database-backed luxury salon website and secure admin dashboard crafted in an obsidian black, warm beige, crisp white, and brushed rose-gold aesthetic. Zero external installs required — runs directly on Windows using the built-in .NET/PowerShell HTTP server.

---

## How to Run

1. Double-click **`Start 365 Days Salon.bat`**.
2. Keep the terminal window open while using the site.
3. Your browser opens automatically:
   - **Live Website:** `http://127.0.0.1:3650/`
   - **Admin Dashboard:** `http://127.0.0.1:3650/admin`

> **Default Admin Login** (change immediately after first login under **Settings & Contact**):
> - **Username:** `admin`
> - **Password:** `Salon365@Admin`

---

## Key Features

### Public Website (`public/index.html`)
- **Luxury Theme:** Black, beige, white, and rose-gold design system with `Cormorant Garamond` & `Plus Jakarta Sans` typography, custom SVG monogram logo, smooth scroll-reveal animations, and responsive mobile/tablet/desktop layouts.
- **Sticky Navbar & Mobile Drawer:** Smooth section scrolling, active link highlighting, mobile menu drawer, and direct Owner Admin link.
- **Hero Section:** Full-bleed luxury salon photography, headline *"Look Beautiful. Feel Confident. Every Day."*, dual CTAs (*Book Your Appointment* & *Explore Our Services*), and live stats strip.
- **About Us:** *"Welcome to 365 Days Salon"* with all five core pillars (staff, premium products, hygienic environment, personalized service, customer satisfaction).
- **Our Services:** All 12 signature services with category filtering, hover animations, detail modal, quick-book pre-selection, and *"View All Services"* toggle.
- **Pricing Menu:** Clean editorial price list dynamically synchronized with the database — edit any price in the Admin Dashboard and it updates on the live site immediately.
- **Photo Gallery:** Filterable grid covering salon interior, hair transformations, makeup looks, hair styling, and beauty treatments with interactive keyboard-accessible lightbox.
- **Appointment Booking:** Functional form storing bookings directly in `data/salon-db.json`, displaying a unique booking reference (`365-XXXX`) and one-click WhatsApp confirmation link.
- **Customer Reviews:** Star-rated testimonial cards with average score summary and a *"Share Your Experience"* submission modal.
- **Contact & Maps:** Editable salon address, phone, email, opening hours, embedded Google Maps, WhatsApp button, Instagram link, and floating WhatsApp booking button.

### Secure Admin Dashboard (`public/admin.html`)
- **Salted PBKDF2 Authentication:** Passwords are stored as salted 100,000-iteration PBKDF2 hashes in `data/admin-auth.json` (outside the public static directory) with `HttpOnly; SameSite=Strict` session cookies and login rate limiting.
- **Overview KPIs:** Pending requests, total bookings, unique customers, and estimated booked revenue.
- **Appointment Management:** Search & filter by status, **Accept / Confirm**, **Reject**, **Mark Complete**, add internal stylist notes, open WhatsApp directly with the guest, or delete bookings.
- **Customer Directory:** Automatically aggregates unique guests, booking counts, services booked, last visit date, and estimated spend.
- **Services & Prices Manager:** Add, edit, hide/show, feature, upload images for, or delete any service and price.
- **Gallery Manager:** Add new gallery photos via **file upload** (PNG/JPG/WEBP, validated & stored safely in `public/uploads/`) or URL, and remove photos.
- **Reviews Manager:** Add testimonials, toggle website visibility, or delete entries.
- **Settings & Security:** Edit salon address, phone, WhatsApp, email, opening hours, Instagram/Facebook links, Google Maps URLs, currency symbol, tagline, hero text, and change the admin password.

---

## Project Structure

```
365 days salon/
├── Start 365 Days Salon.bat   # One-click server launcher
├── server.ps1                 # HTTP server, REST API, PBKDF2 auth & file uploads
├── data/
│   ├── salon-db.json          # Persistent JSON database (auto-saved atomically)
│   └── admin-auth.json        # Generated on first run (never served publicly)
└── public/
    ├── index.html             # Main website (SEO meta + LocalBusiness schema)
    ├── admin.html             # Secure admin dashboard
    ├── css/                   # styles.css & admin.css
    ├── js/                    # main.js, admin.js, seed-data.js
    ├── images/                # Bespoke luxury salon photography
    └── uploads/               # Admin-uploaded gallery/service photos
```
