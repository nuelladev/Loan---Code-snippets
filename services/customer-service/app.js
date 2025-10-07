const express = require('express');
const { Pool } = require('pg');
const redis = require('redis');

const app = express();
const PORT = process.env.PORT || 3002;

const db = new Pool({
  host: process.env.POSTGRES_HOST || 'localhost',
  port: process.env.POSTGRES_PORT || 5432,
  database: process.env.POSTGRES_DB || 'loan_processing',
  user: process.env.POSTGRES_USER || 'loan_user',
  password: process.env.POSTGRES_PASSWORD || 'secure_password'
});

const redisClient = redis.createClient({
  host: process.env.REDIS_HOST || 'localhost',
  port: process.env.REDIS_PORT || 6379
});

app.use(express.json());

class CustomerService {
  constructor() {
    this.db = db;
    this.redis = redisClient;
  }

  async getCustomer(customerId) {
    const cacheKey = `customer:${customerId}`;
    
    const cached = await this.redis.get(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }
    
    const customer = await this.db.query(
      'SELECT * FROM customers WHERE customer_id = $1', 
      [customerId]
    );
    
    if (customer.rows[0]) {
      await this.redis.setex(cacheKey, 3600, 
        JSON.stringify(customer.rows[0]));
    }
    
    return customer.rows[0];
  }
}

const customerService = new CustomerService();

app.get('/api/customers/:customerId', async (req, res) => {
  try {
    const customer = await customerService.getCustomer(req.params.customerId);
    if (!customer) {
      return res.status(404).json({ error: 'Customer not found' });
    }
    res.json(customer);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch customer' });
  }
});

app.listen(PORT, () => {
  console.log(`Customer service running on port ${PORT}`);
});

app.patch('/api/customers/:customerId/credit-score', authenticateRequest, async (req, res) => {
  try {
    const { customerId } = req.params;
    const { credit_score } = req.body;

    if (!credit_score || credit_score < 300 || credit_score > 850) {
      return res.status(400).json({
        error: 'Valid credit score (300-850) required'
      });
    }

    const result = await db.query(
      `UPDATE customers 
       SET credit_score = $1, updated_at = NOW() 
       WHERE customer_id = $2 
       RETURNING *`,
      [credit_score, customerId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    const customer = result.rows[0];

    await redisClient.setEx(`customer:${customerId}`, 3600, JSON.stringify(customer));

    res.json(customer);
    console.log(`Credit score updated for customer: ${customerId}`);

  } catch (error) {
    console.error('Error updating credit score:', error);
    res.status(500).json({ error: 'Failed to update credit score' });
  }
});

app.get('/api/customers', authenticateRequest, async (req, res) => {
  try {
    const { page = 1, limit = 20, search } = req.query;
    const offset = (page - 1) * limit;

    let query = 'SELECT * FROM customers';
    let params = [limit, offset];
    let paramCount = 2;

    if (search) {
      query += ` WHERE name ILIKE $${++paramCount} OR email ILIKE $${paramCount}`;
      params.push(`%${search}%`);
    }

    query += ' ORDER BY created_at DESC LIMIT $1 OFFSET $2';

    const result = await db.query(query, params);
    
    let countQuery = 'SELECT COUNT(*) as total FROM customers';
    let countParams = [];
    
    if (search) {
      countQuery += ' WHERE name ILIKE $1 OR email ILIKE $1';
      countParams.push(`%${search}%`);
    }

    const countResult = await db.query(countQuery, countParams);

    res.json({
      customers: result.rows,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total: parseInt(countResult.rows[0].total),
        pages: Math.ceil(countResult.rows[0].total / limit)
      }
    });

  } catch (error) {
    console.error('Error listing customers:', error);
    res.status(500).json({ error: 'Failed to list customers' });
  }
});

app.listen(PORT, async () => {
  try {
    await redisClient.connect();
    await initializeDatabase();
    console.log(`Customer Service running on port ${PORT}`);
    console.log(`Health check: http://localhost:${PORT}/health`);
  } catch (error) {
    console.error('Failed to start customer service:', error);
    process.exit(1);
  }
});

module.exports = app;