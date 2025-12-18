const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const fetch = require('node-fetch');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

/* ---------------- MIDDLEWARE ---------------- */
app.use(cors());
app.use(express.json());

/* ---------------- DB ---------------- */
mongoose.connect(
  process.env.MONGODB_URI || 'mongodb://localhost:27017/chatbot-analytics'
)
.then(() => console.log('✅ MongoDB connected'))
.catch(err => console.error('❌ MongoDB error:', err));

/* ---------------- SCHEMA ---------------- */
const ConversationSchema = new mongoose.Schema({
  userQuery: String,
  botResponse: String,
  responseTime: Number,
  source: String,
  hasError: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now }
});

const Conversation = mongoose.model('Conversation', ConversationSchema);

/* ---------------- COHERE CONFIG ---------------- */
const { CohereClient } = require('cohere-ai');
const COHERE_API_KEY = process.env.COHERE_API_KEY;
const COHERE_MODEL = 'command-r7b-12-2024';

console.log('🔑 API Key loaded:', !!COHERE_API_KEY);
console.log('🤖 Model:', COHERE_MODEL);

let cohere = null;
if (COHERE_API_KEY) {
  cohere = new CohereClient({
    token: COHERE_API_KEY,
  });
}

/* ---------------- COHERE CALL ---------------- */
async function callCohere(prompt) {
  if (!cohere) {
    throw new Error('Cohere client not initialized (missing API key)');
  }

  const start = Date.now();

  try {
    const response = await cohere.chat({
        model: COHERE_MODEL,
        message: prompt,
        temperature: 0.3,
    });
  
    if (!response || !response.text) {
        throw new Error('No content generated');
    }

    return {
        text: response.text.trim(),
        time: Date.now() - start
    };
  } catch (error) {
    console.error("❌ Cohere error:", error);
    throw error;
  }
}

/* ---------------- ROUTES ---------------- */

// Chat
app.post('/api/chat', async (req, res) => {
  const { message } = req.body;
  if (!message) return res.status(400).json({ error: 'Message required' });

  try {
    const result = await callCohere(message);

    await Conversation.create({
      userQuery: message,
      botResponse: result.text,
      responseTime: result.time,
      source: 'cohere',
      hasError: false
    });

    res.json({
      response: result.text,
      responseTime: result.time,
      source: 'cohere',
      hasError: false
    });

  } catch (err) {
    console.error('❌ Cohere failed:', err.message);

    await Conversation.create({
      userQuery: message,
      botResponse: 'Mock response (Cohere unavailable)',
      responseTime: 0,
      source: 'mock',
      hasError: true
    });

    res.json({
      response: 'Mock response (Cohere unavailable)',
      source: 'mock',
      hasError: true
    });
  }
});

// Analytics
app.get('/api/analytics', async (req, res) => {
  try {
    const totalConversations = await Conversation.countDocuments();
    const errorCount = await Conversation.countDocuments({ hasError: true });
    
    // Calculate average response time
    const avgResponseTimeResult = await Conversation.aggregate([
      { $group: { _id: null, avgTime: { $avg: '$responseTime' } } }
    ]);
    const avgResponseTime = avgResponseTimeResult.length > 0 ? avgResponseTimeResult[0].avgTime : 0;

    // Common queries (simple grouping by userQuery)
    const commonQueries = await Conversation.aggregate([
      { $group: { _id: '$userQuery', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 5 }
    ]);

    // Response time stats
    const responseTimeStats = await Conversation.aggregate([
      { 
        $group: { 
          _id: null, 
          minTime: { $min: '$responseTime' }, 
          maxTime: { $max: '$responseTime' },
          avgTime: { $avg: '$responseTime' }
        } 
      }
    ]);

    res.json({
      totalConversations,
      errorRate: totalConversations > 0 ? ((errorCount / totalConversations) * 100).toFixed(2) : 0,
      avgResponseTime: avgResponseTime.toFixed(2),
      commonQueries,
      responseTimeStats: responseTimeStats.length > 0 ? responseTimeStats[0] : { minTime: 0, maxTime: 0, avgTime: 0 }
    });
  } catch (err) {
    console.error('❌ Analytics error:', err);
    res.status(500).json({ error: 'Failed to fetch analytics' });
  }
});

// Logs with filter
app.get('/api/logs/filter', async (req, res) => {
    const { startDate, endDate } = req.query;
    if (!startDate || !endDate) {
        return res.status(400).json({ error: 'Start and end dates required' });
    }

    try {
        // Adjust end date to include the full day
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);

        const logs = await Conversation.find({
            createdAt: {
                $gte: new Date(startDate),
                $lte: end
            }
        }).sort({ createdAt: -1 });

        res.json(logs);
    } catch (err) {
        console.error('❌ Filter error:', err);
        res.status(500).json({ error: 'Failed to filter logs' });
    }
});

// Logs
app.get('/api/logs', async (req, res) => {
  const logs = await Conversation.find().sort({ createdAt: -1 });
  res.json(logs);
});

// Health
app.get('/api/health', (req, res) => {
  res.json({
    server: 'ok',
    mongodb: mongoose.connection.readyState === 1 ? 'connected' : 'down',
    model: COHERE_MODEL,
    time: new Date().toISOString()
  });
});

/* ---------------- START ---------------- */
app.listen(PORT, () => {
  console.log(`🚀 Server running at http://localhost:${PORT}`);
});
