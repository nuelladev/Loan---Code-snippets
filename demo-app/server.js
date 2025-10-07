const express = require('express');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

const app = express();
const PORT = 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Simple in-memory "database" (simulating PostgreSQL)
const loanApplications = [];

// Simple in-memory "cache" (simulating Redis)
const cache = new Map();

// Simple in-memory "event queue" (simulating Kafka)
const eventQueue = [];

// Event publisher (simulating Kafka producer)
function publishEvent(eventType, data) {
    const event = {
        id: uuidv4(),
        type: eventType,
        timestamp: new Date().toISOString(),
        data: data
    };
    
    eventQueue.push(event);
    console.log(`📢 Event Published: ${eventType}`, event);
    
    // Simulate event processing
    setTimeout(() => processEvent(event), 100);
}

// Event processor (simulating Kafka consumer)
function processEvent(event) {
    switch (event.type) {
        case 'loan.application.submitted':
            console.log(`🔄 Processing loan application: ${event.data.applicationId}`);
            // Simulate credit check, validation, etc.
            setTimeout(() => {
                updateApplicationStatus(event.data.applicationId, 'under_review');
                publishEvent('loan.application.under_review', event.data);
            }, 2000);
            break;
            
        case 'loan.application.under_review':
            console.log(`📋 Application under review: ${event.data.applicationId}`);
            // Simulate decision making
            setTimeout(() => {
                const decision = Math.random() > 0.3 ? 'approved' : 'rejected';
                updateApplicationStatus(event.data.applicationId, decision);
                publishEvent('loan.application.decided', { 
                    ...event.data, 
                    decision 
                });
            }, 3000);
            break;
            
        case 'loan.application.decided':
            console.log(`✅ Application decided: ${event.data.applicationId} - ${event.data.decision}`);
            break;
    }
}

// Helper function to update application status
function updateApplicationStatus(applicationId, status) {
    const app = loanApplications.find(a => a.id === applicationId);
    if (app) {
        app.status = status;
        app.updatedAt = new Date().toISOString();
        
        // Update cache
        cache.set(`application:${applicationId}`, app);
        console.log(`📝 Updated application ${applicationId} status to: ${status}`);
    }
}

// API Routes

// Submit loan application (REST API vs legacy SOAP)
app.post('/api/loan-applications', (req, res) => {
    try {
        // Basic validation
        const { customerName, email, loanAmount, purpose } = req.body;
        
        if (!customerName || !email || !loanAmount || !purpose) {
            return res.status(400).json({
                error: 'Missing required fields',
                required: ['customerName', 'email', 'loanAmount', 'purpose']
            });
        }
        
        if (loanAmount <= 0 || loanAmount > 1000000) {
            return res.status(400).json({
                error: 'Invalid loan amount',
                message: 'Loan amount must be between $1 and $1,000,000'
            });
        }
        
        // Create loan application
        const application = {
            id: uuidv4(),
            customerName,
            email,
            loanAmount: parseFloat(loanAmount),
            purpose,
            status: 'submitted',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };
        
        // Store in "database"
        loanApplications.push(application);
        
        // Store in "cache" for quick access
        cache.set(`application:${application.id}`, application);
        
        // Publish event (event-driven architecture)
        publishEvent('loan.application.submitted', {
            applicationId: application.id,
            customerName: application.customerName,
            loanAmount: application.loanAmount
        });
        
        // Return response
        res.status(201).json({
            message: 'Loan application submitted successfully',
            applicationId: application.id,
            status: application.status,
            estimatedProcessingTime: '2-3 business days'
        });
        
    } catch (error) {
        console.error('Error submitting loan application:', error);
        res.status(500).json({
            error: 'Internal server error',
            message: 'Failed to submit loan application'
        });
    }
});

// Get application status
app.get('/api/loan-applications/:id', (req, res) => {
    try {
        const { id } = req.params;
        
        // Try cache first (simulating Redis lookup)
        let application = cache.get(`application:${id}`);
        
        if (!application) {
            // Fallback to "database" lookup
            application = loanApplications.find(app => app.id === id);
            
            if (application) {
                // Store in cache for next time
                cache.set(`application:${id}`, application);
            }
        }
        
        if (!application) {
            return res.status(404).json({
                error: 'Application not found',
                applicationId: id
            });
        }
        
        res.json({
            applicationId: application.id,
            customerName: application.customerName,
            loanAmount: application.loanAmount,
            purpose: application.purpose,
            status: application.status,
            createdAt: application.createdAt,
            updatedAt: application.updatedAt
        });
        
    } catch (error) {
        console.error('Error getting application:', error);
        res.status(500).json({
            error: 'Internal server error'
        });
    }
});

// Get all applications (for demo purposes)
app.get('/api/loan-applications', (req, res) => {
    res.json({
        applications: loanApplications.map(app => ({
            applicationId: app.id,
            customerName: app.customerName,
            loanAmount: app.loanAmount,
            status: app.status,
            createdAt: app.createdAt
        })),
        total: loanApplications.length
    });
});

// Health check endpoint (microservices pattern)
app.get('/health', (req, res) => {
    res.json({
        status: 'healthy',
        service: 'loan-application-service',
        version: '1.0.0',
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        database: 'connected',
        cache: 'connected',
        eventQueue: 'connected'
    });
});

// Serve the frontend
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start server
app.listen(PORT, () => {
    console.log(`🚀 Loan Application Demo Server running on http://localhost:${PORT}`);
    console.log(`📊 Health check: http://localhost:${PORT}/health`);
    console.log(`📋 API Documentation:`);
    console.log(`   POST /api/loan-applications - Submit new application`);
    console.log(`   GET  /api/loan-applications/:id - Get application status`);
    console.log(`   GET  /api/loan-applications - List all applications`);
});