const express = require('express');
const cors = require('cors');
const path = require('path');
const pool = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const LOW_STOCK_THRESHOLD = 10;

app.get('/api/health', async (_req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/dashboard', async (_req, res) => {
  try {
    const [totals] = await pool.query(
      `SELECT
        COUNT(*) AS totalProducts,
        COALESCE(SUM(quantity), 0) AS totalStock
      FROM products`
    );

    const [todaySales] = await pool.query(
      `SELECT
        COALESCE(SUM(total_amount), 0) AS todaySales,
        COALESCE(SUM(total_profit), 0) AS todayProfit
      FROM sales
      WHERE DATE(created_at) = CURDATE()`
    );

    const [overallProfit] = await pool.query(
      `SELECT COALESCE(SUM(total_profit), 0) AS totalProfit
       FROM sales`
    );

    const [lowStock] = await pool.query(
      `SELECT id, name, quantity
       FROM products
       WHERE quantity <= ?
       ORDER BY quantity ASC`,
      [LOW_STOCK_THRESHOLD]
    );

    res.json({
      totalProducts: totals[0].totalProducts,
      totalStock: totals[0].totalStock,
      todaySales: todaySales[0].todaySales,
      todayProfit: todaySales[0].todayProfit,
      totalProfit: overallProfit[0].totalProfit,
      lowStock,
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to load dashboard data', error: error.message });
  }
});

app.get('/api/products', async (req, res) => {
  try {
    const { search = '', category = '' } = req.query;

    const [rows] = await pool.query(
      `SELECT * FROM products
       WHERE (? = '' OR name LIKE CONCAT('%', ?, '%'))
       AND (? = '' OR category = ?)
       ORDER BY created_at DESC`,
      [search, search, category, category]
    );

    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch products', error: error.message });
  }
});

app.post('/api/products', async (req, res) => {
  try {
    const { name, category, purchase_price, sale_price, quantity, supplier_name } = req.body;

    if (!name || !category || purchase_price == null || sale_price == null || quantity == null) {
      return res.status(400).json({ message: 'Missing required product fields' });
    }

    const [result] = await pool.query(
      `INSERT INTO products
       (name, category, purchase_price, sale_price, quantity, supplier_name)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [name, category, purchase_price, sale_price, quantity, supplier_name || null]
    );

    await pool.query(
      `INSERT INTO stock_history (product_id, change_type, quantity_changed, reference_type, notes)
       VALUES (?, 'IN', ?, 'INITIAL', 'Initial stock added')`,
      [result.insertId, quantity]
    );

    res.status(201).json({ id: result.insertId, message: 'Product created successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to add product', error: error.message });
  }
});

app.get('/api/stock/history', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT sh.*, p.name AS product_name
       FROM stock_history sh
       JOIN products p ON p.id = sh.product_id
       ORDER BY sh.created_at DESC
       LIMIT 100`
    );

    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch stock history', error: error.message });
  }
});

app.get('/api/suppliers', async (_req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM suppliers ORDER BY created_at DESC');
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch suppliers', error: error.message });
  }
});

app.post('/api/suppliers', async (req, res) => {
  try {
    const { name, phone, address } = req.body;
    if (!name) {
      return res.status(400).json({ message: 'Supplier name is required' });
    }

    const [result] = await pool.query(
      `INSERT INTO suppliers (name, phone, address) VALUES (?, ?, ?)`,
      [name, phone || null, address || null]
    );

    res.status(201).json({ id: result.insertId, message: 'Supplier added successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to add supplier', error: error.message });
  }
});

app.post('/api/purchases', async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const { supplier_id, product_id, quantity, unit_cost } = req.body;

    if (!supplier_id || !product_id || !quantity || !unit_cost) {
      return res.status(400).json({ message: 'Missing purchase fields' });
    }

    const total_cost = Number(quantity) * Number(unit_cost);

    await connection.beginTransaction();

    const [purchaseResult] = await connection.query(
      `INSERT INTO purchases (supplier_id, product_id, quantity, unit_cost, total_cost)
       VALUES (?, ?, ?, ?, ?)`,
      [supplier_id, product_id, quantity, unit_cost, total_cost]
    );

    await connection.query(
      `UPDATE products
       SET quantity = quantity + ?,
           purchase_price = ?
       WHERE id = ?`,
      [quantity, unit_cost, product_id]
    );

    await connection.query(
      `INSERT INTO stock_history (product_id, change_type, quantity_changed, reference_type, reference_id, notes)
       VALUES (?, 'IN', ?, 'PURCHASE', ?, 'Stock received from supplier')`,
      [product_id, quantity, purchaseResult.insertId]
    );

    await connection.commit();

    res.status(201).json({ message: 'Purchase recorded and stock updated' });
  } catch (error) {
    await connection.rollback();
    res.status(500).json({ message: 'Failed to record purchase', error: error.message });
  } finally {
    connection.release();
  }
});

app.post('/api/sales', async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const { items } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'Sale must include at least one item' });
    }

    await connection.beginTransaction();

    const [saleResult] = await connection.query(
      `INSERT INTO sales (invoice_no, total_amount, total_profit)
       VALUES (?, 0, 0)`,
      [`INV-${Date.now()}`]
    );

    let totalAmount = 0;
    let totalProfit = 0;

    for (const item of items) {
      const { product_id, quantity } = item;

      const [productRows] = await connection.query(
        'SELECT * FROM products WHERE id = ? FOR UPDATE',
        [product_id]
      );

      if (!productRows.length) {
        throw new Error(`Product not found (ID: ${product_id})`);
      }

      const product = productRows[0];

      if (product.quantity < quantity) {
        throw new Error(`Insufficient stock for ${product.name}`);
      }

      const unitPrice = Number(product.sale_price);
      const unitCost = Number(product.purchase_price);
      const lineTotal = unitPrice * Number(quantity);
      const lineProfit = (unitPrice - unitCost) * Number(quantity);

      totalAmount += lineTotal;
      totalProfit += lineProfit;

      await connection.query(
        `INSERT INTO sale_items
         (sale_id, product_id, quantity, unit_price, unit_cost, line_total, line_profit)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [saleResult.insertId, product_id, quantity, unitPrice, unitCost, lineTotal, lineProfit]
      );

      await connection.query(
        'UPDATE products SET quantity = quantity - ? WHERE id = ?',
        [quantity, product_id]
      );

      await connection.query(
        `INSERT INTO stock_history (product_id, change_type, quantity_changed, reference_type, reference_id, notes)
         VALUES (?, 'OUT', ?, 'SALE', ?, 'Stock sold')`,
        [product_id, quantity, saleResult.insertId]
      );
    }

    await connection.query(
      'UPDATE sales SET total_amount = ?, total_profit = ? WHERE id = ?',
      [totalAmount, totalProfit, saleResult.insertId]
    );

    await connection.commit();

    const [invoice] = await pool.query(
      `SELECT s.*, si.product_id, si.quantity, si.unit_price, si.line_total, p.name AS product_name
       FROM sales s
       JOIN sale_items si ON si.sale_id = s.id
       JOIN products p ON p.id = si.product_id
       WHERE s.id = ?`,
      [saleResult.insertId]
    );

    res.status(201).json({
      message: 'Sale completed successfully',
      saleId: saleResult.insertId,
      totalAmount,
      totalProfit,
      invoice,
    });
  } catch (error) {
    await connection.rollback();
    res.status(500).json({ message: 'Failed to process sale', error: error.message });
  } finally {
    connection.release();
  }
});

app.get('/api/reports/daily-sales', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT DATE(created_at) AS date,
              COUNT(*) AS total_invoices,
              COALESCE(SUM(total_amount), 0) AS total_sales,
              COALESCE(SUM(total_profit), 0) AS total_profit
       FROM sales
       GROUP BY DATE(created_at)
       ORDER BY DATE(created_at) DESC
       LIMIT 30`
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch daily sales report', error: error.message });
  }
});

app.get('/api/reports/monthly-profit', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT DATE_FORMAT(created_at, '%Y-%m') AS month,
              COALESCE(SUM(total_amount), 0) AS total_sales,
              COALESCE(SUM(total_profit), 0) AS total_profit
       FROM sales
       GROUP BY DATE_FORMAT(created_at, '%Y-%m')
       ORDER BY month DESC
       LIMIT 12`
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch monthly profit report', error: error.message });
  }
});

app.get('/api/reports/top-products', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT p.name,
              SUM(si.quantity) AS qty_sold,
              SUM(si.line_total) AS revenue,
              SUM(si.line_profit) AS profit
       FROM sale_items si
       JOIN products p ON p.id = si.product_id
       GROUP BY p.id, p.name
       ORDER BY qty_sold DESC
       LIMIT 10`
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch top selling products', error: error.message });
  }
});

app.get('/api/reports/stock', async (_req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, name, category, quantity, purchase_price, sale_price,
              (quantity * purchase_price) AS stock_value
       FROM products
       ORDER BY quantity ASC`
    );
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch stock report', error: error.message });
  }
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
