# Truck Spare Parts Shop Management Software

A complete small-business management solution for truck spare parts inventory, sales, purchases, stock control, and business reporting.

## Features

### 1) Dashboard
- Total products
- Total stock quantity
- Today's sales
- Today's profit
- Total profit
- Low stock alerts

### 2) Product Management
- Add new products
- Product fields:
  - Product name
  - Category (Wheel & Tyre, Brake System, Air System, Engine Parts, Electrical, Bearings & Suspension, Oils & Maintenance, Driver Utilities)
  - Purchase price
  - Sale price
  - Quantity
  - Supplier name
- Search and filter products

### 3) Stock Management
- Automatic stock reduction after sale
- Automatic stock increase after purchase
- Low stock notification on dashboard
- Stock history tracking (IN/OUT)

### 4) Sales System
- Create new sale invoice
- Select product and quantity
- Auto-calculate line totals
- Total profit calculation
- Print bill option

### 5) Purchase System
- Add supplier
- Record purchases
- Automatic stock update

### 6) Reports
- Daily sales report
- Monthly profit report
- Top selling products report
- Stock report

### 7) User Interface
- Modern, clean dashboard UI
- Sidebar navigation
- Mobile responsive layout
- Product search and category filtering

## Technology Stack
- **Frontend:** HTML, CSS, Vanilla JavaScript (responsive SPA style)
- **Backend:** Node.js + Express API
- **Database:** MySQL

---

## Project Structure

```text
.
├── db.js
├── server.js
├── schema.sql
├── .env.example
├── package.json
└── public
    ├── index.html
    ├── styles.css
    └── app.js
```

## Installation & Setup

### 1. Clone / open project
```bash
cd /workspace/Truck-Spare-Parts-Shop-Management-Software
```

### 2. Install dependencies
```bash
npm install
```

### 3. Configure environment
```bash
cp .env.example .env
```

Update `.env` with your MySQL credentials.

### 4. Create database schema
```bash
mysql -u root -p < schema.sql
```

### 5. Run server
```bash
npm start
```

### 6. Open in browser
```text
http://localhost:3000
```

---

## API Summary

- `GET /api/dashboard`
- `GET /api/products?search=&category=`
- `POST /api/products`
- `GET /api/stock/history`
- `GET /api/suppliers`
- `POST /api/suppliers`
- `POST /api/purchases`
- `POST /api/sales`
- `GET /api/reports/daily-sales`
- `GET /api/reports/monthly-profit`
- `GET /api/reports/top-products`
- `GET /api/reports/stock`

## Notes
- Ensure MySQL service is running.
- All stock updates are transactional for sales and purchases.
- Use the **Print Bill** button in the Sales module to print invoices.
