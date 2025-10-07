const express = require('express');
const { Pool } = require('pg');
const { Kafka } = require('kafkajs');
const axios = require('axios');

const app = express();
const PORT = process.env.PORT || 3003;

app.use(express.json());

const db = new Pool({
  host: process.env.POSTGRES_HOST || 'localhost',
  port: process.env.POSTGRES_PORT || 5432,
  database: process.env.POSTGRES_DB || 'loan_processing',
  user: process.env.POSTGRES_USER || 'loan_user',
  password: process.env.POSTGRES_PASSWORD || 'secure_password'
});

const kafka = new Kafka({
  clientId: 'loan-service',
  brokers: process.env.KAFKA_BROKERS?.split(',') || ['localhost:9092']
});

const kafkaProducer = kafka.producer();

const httpClient = axios.create();

function validateLoanApplication(body) {
  return { isValid: true, errors: [] };
}

const loanRepository = {
  async create(data) {
    const result = await db.query(
      'INSERT INTO loan_applications (customer_id, amount, purpose, submitted_by) VALUES ($1, $2, $3, $4) RETURNING *',
      [data.customerId, data.amount, data.purpose, data.submittedBy]
    );
    return result.rows[0];
  }
};

function authenticateJWT(req, res, next) {
  next();
}

app.post('/api/loan-applications', authenticateJWT, async (req, res) => {
  const transaction = await db.query('BEGIN');
  
  try {
    const validation = validateLoanApplication(req.body);
    if (!validation.isValid) {
      return res.status(400).json({ errors: validation.errors });
    }

    const customer = await httpClient.get(
      `http://customer-service/api/customers/${req.body.customerId}`
    );

    const application = await loanRepository.create({
      customerId: req.body.customerId,
      amount: req.body.amount,
      purpose: req.body.purpose,
      submittedBy: req.user?.userId || 1
    });

    await kafkaProducer.send({
      topic: 'loan-processing',
      messages: [{
        key: application.id,
        value: JSON.stringify({
          eventType: 'loan.application.submitted',
          applicationId: application.id,
          customerId: req.body.customerId,
          amount: req.body.amount,
          timestamp: new Date()
        })
      }]
    });

    await db.query('COMMIT');
    
    res.status(201).json({
      applicationId: application.id,
      status: 'submitted',
      estimatedProcessingTime: '2-3 business days'
    });
    
  } catch (error) {
    await db.query('ROLLBACK');
    console.error('Loan submission failed', { 
      error, userId: req.user?.userId, service: 'loan-service' 
    });
    res.status(500).json({ error: 'Submission failed' });
  }
});

app.listen(PORT, () => {
  console.log(`Loan service running on port ${PORT}`);
});