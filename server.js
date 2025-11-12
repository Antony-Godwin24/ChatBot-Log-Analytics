const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const fetch = require('node-fetch');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// MongoDB Connection
mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/chatbot-analytics')
.then(() => console.log('✅ MongoDB connected successfully'))
.catch(err => console.log('❌ MongoDB connection error:', err));

// Conversation Schema
const conversationSchema = new mongoose.Schema({
  userQuery: { type: String, required: true },
  botResponse: { type: String, required: true },
  timestamp: { type: Date, default: Date.now },
  responseTime: { type: Number, required: true },
  hasError: { type: Boolean, default: false },
  errorMessage: { type: String, default: '' },
  responseSource: { type: String, default: 'gemini' }
});

const Conversation = mongoose.model('Conversation', conversationSchema);

// Gemini API Configuration
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

// Use the latest Gemini 2.5 Flash model (free tier)
const ACTIVE_GEMINI_MODEL = 'gemini-2.0-flash-001'; // Using stable 2.0 Flash model

// Enhanced mock responses for fallback
const mockResponses = [
  "I understand your question about '{query}'. Here's a detailed response...",
  "That's an interesting point about '{query}'. Let me share what I know...",
  "Regarding '{query}', I'd be happy to help. Here's what I can tell you...",
  "I've received your message about '{query}'. Based on my analysis...",
  "Thanks for asking about '{query}'. My response is..."
];

function getMockResponse(userQuery) {
  const randomResponse = mockResponses[Math.floor(Math.random() * mockResponses.length)];
  const shortQuery = userQuery.length > 30 ? userQuery.substring(0, 30) + '...' : userQuery;
  return randomResponse.replace('{query}', shortQuery);
}

// Generate chatbot response using Gemini API
async function generateChatbotResponse(userQuery) {
  const startTime = Date.now();
  
  // If no API key, use mock responses
  if (!GEMINI_API_KEY) {
    console.log('⚠️ Using mock responses (no API key)');
    await new Promise(resolve => setTimeout(resolve, 800));
    return {
      response: getMockResponse(userQuery),
      responseTime: 800,
      hasError: false,
      source: 'mock'
    };
  }

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${ACTIVE_GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;
    
    console.log(`🔧 Calling Gemini API with model: ${ACTIVE_GEMINI_MODEL}`);
    
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [{
          parts: [{
            text: userQuery
          }]
        }],
        generationConfig: {
          temperature: 0.7,
          topK: 40,
          topP: 0.95,
          maxOutputTokens: 1024,
        }
      })
    });

    const endTime = Date.now();
    const responseTime = endTime - startTime;

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`❌ Gemini API Error (HTTP ${response.status}):`, errorText);
      throw new Error(`API returned ${response.status}`);
    }

    const data = await response.json();
    
    if (data.candidates && data.candidates[0] && data.candidates[0].content) {
      console.log('✅ Gemini API call successful');
      return {
        response: data.candidates[0].content.parts[0].text,
        responseTime: responseTime,
        hasError: false,
        source: 'gemini'
      };
    } else {
      console.error('❌ Unexpected API response structure:', JSON.stringify(data, null, 2));
      throw new Error('Invalid response format from Gemini API');
    }
  } catch (error) {
    console.error('❌ Gemini API failed:', error.message);
    const endTime = Date.now();
    
    // Fallback to mock response
    return {
      response: getMockResponse(userQuery),
      responseTime: endTime - startTime,
      hasError: false,
      source: 'mock',
      errorMessage: `Gemini API failed: ${error.message}`
    };
  }
}

// Test Gemini API connection on startup
async function testGeminiConnection() {
  try {
    console.log('🧪 Testing Gemini API connection...');
    
    if (!GEMINI_API_KEY) {
      console.log('❌ No Gemini API key found');
      return { status: 'no_key', message: 'No API key configured' };
    }
    
    const testResponse = await generateChatbotResponse('Hello, please respond with "OK" if you can read this.');
    
    if (testResponse.source === 'gemini') {
      console.log('✅ Gemini API connection successful');
      return { 
        status: 'connected', 
        message: 'API is working',
        model: ACTIVE_GEMINI_MODEL
      };
    } else {
      console.log('⚠️ Gemini API not available, using mock mode');
      return { 
        status: 'mock', 
        message: 'Using mock responses',
        error: testResponse.errorMessage
      };
    }
  } catch (error) {
    console.log('❌ Gemini API test failed:', error.message);
    return { status: 'error', message: error.message };
  }
}

// Routes

// Send message to chatbot
app.post('/api/chat', async (req, res) => {
  try {
    const { message } = req.body;
    
    if (!message) {
      return res.status(400).json({ error: 'Message is required' });
    }

    console.log('💬 Received message:', message.substring(0, 100));
    const chatbotResponse = await generateChatbotResponse(message);
    
    // Save conversation to database
    const conversation = new Conversation({
      userQuery: message,
      botResponse: chatbotResponse.response,
      responseTime: chatbotResponse.responseTime,
      hasError: chatbotResponse.hasError || false,
      errorMessage: chatbotResponse.errorMessage || '',
      responseSource: chatbotResponse.source || 'mock'
    });

    await conversation.save();

    res.json({
      response: chatbotResponse.response,
      responseTime: chatbotResponse.responseTime,
      hasError: chatbotResponse.hasError || false,
      source: chatbotResponse.source || 'mock'
    });
  } catch (error) {
    console.error('💥 Chat endpoint error:', error);
    res.status(500).json({ 
      error: 'Internal server error',
      message: error.message 
    });
  }
});

// Get all conversation logs
app.get('/api/logs', async (req, res) => {
  try {
    const logs = await Conversation.find().sort({ timestamp: -1 });
    res.json(logs);
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch logs' });
  }
});

// Get analytics data
app.get('/api/analytics', async (req, res) => {
  try {
    const totalConversations = await Conversation.countDocuments();
    const errorCount = await Conversation.countDocuments({ hasError: true });
    const geminiCount = await Conversation.countDocuments({ responseSource: 'gemini' });
    const mockCount = await Conversation.countDocuments({ responseSource: 'mock' });
    
    const avgResponseTime = await Conversation.aggregate([
      { $match: { hasError: false } },
      { $group: { _id: null, avgResponseTime: { $avg: '$responseTime' } } }
    ]);
    
    // Most common queries (top 10)
    const commonQueries = await Conversation.aggregate([
      { $group: { _id: '$userQuery', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 }
    ]);

    // Response time distribution
    const responseTimeStats = await Conversation.aggregate([
      { $match: { hasError: false } },
      { $group: {
        _id: null,
        minTime: { $min: '$responseTime' },
        maxTime: { $max: '$responseTime' },
        avgTime: { $avg: '$responseTime' }
      }}
    ]);

    // Daily conversation stats (last 7 days)
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    
    const dailyStats = await Conversation.aggregate([
      { $match: { timestamp: { $gte: sevenDaysAgo } } },
      { $group: {
        _id: { $dateToString: { format: "%Y-%m-%d", date: "$timestamp" } },
        count: { $sum: 1 },
        avgResponseTime: { $avg: "$responseTime" }
      }},
      { $sort: { _id: 1 } }
    ]);

    res.json({
      totalConversations,
      errorCount,
      geminiCount,
      mockCount,
      errorRate: totalConversations > 0 ? (errorCount / totalConversations * 100).toFixed(2) : 0,
      geminiRate: totalConversations > 0 ? (geminiCount / totalConversations * 100).toFixed(2) : 0,
      avgResponseTime: Math.round(avgResponseTime[0]?.avgResponseTime || 0),
      commonQueries,
      responseTimeStats: responseTimeStats[0] || {},
      dailyStats,
      activeModel: ACTIVE_GEMINI_MODEL
    });
  } catch (error) {
    console.error('Analytics error:', error);
    res.status(500).json({ error: 'Failed to fetch analytics' });
  }
});

// Get conversations by date range
app.get('/api/logs/filter', async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    let filter = {};
    
    if (startDate && endDate) {
      filter.timestamp = {
        $gte: new Date(startDate),
        $lte: new Date(endDate + 'T23:59:59.999Z')
      };
    }
    
    const logs = await Conversation.find(filter).sort({ timestamp: -1 });
    res.json(logs);
  } catch (error) {
    res.status(500).json({ error: 'Failed to filter logs' });
  }
});

// Clear all logs (for testing)
app.delete('/api/logs', async (req, res) => {
  try {
    await Conversation.deleteMany({});
    res.json({ message: 'All logs cleared' });
  } catch (error) {
    res.status(500).json({ error: 'Failed to clear logs' });
  }
});

// Health check endpoint
app.get('/api/health', async (req, res) => {
  try {
    const dbStatus = mongoose.connection.readyState === 1 ? 'connected' : 'disconnected';
    const apiStatus = await testGeminiConnection();
    
    res.json({
      status: 'ok',
      database: dbStatus,
      gemini_api: apiStatus.status,
      active_model: ACTIVE_GEMINI_MODEL,
      message: apiStatus.message,
      api_key_configured: !!GEMINI_API_KEY,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({ status: 'error', error: error.message });
  }
});

// Get system status
app.get('/api/status', (req, res) => {
  res.json({
    gemini_api_key: GEMINI_API_KEY ? 'Configured' : 'Not configured',
    active_model: ACTIVE_GEMINI_MODEL,
    mongodb: mongoose.connection.readyState === 1 ? 'Connected' : 'Disconnected',
    server: 'Running',
    timestamp: new Date().toISOString()
  });
});

app.listen(PORT, async () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  console.log(`🔑 Gemini API Key: ${GEMINI_API_KEY ? 'Loaded' : 'Not configured'}`);
  console.log(`🤖 Using Gemini model: ${ACTIVE_GEMINI_MODEL}`);
  
  // Test Gemini API connection on startup
  const apiStatus = await testGeminiConnection();
  console.log(`📊 API Status: ${apiStatus.status}`);
  console.log(`💡 Visit http://localhost:${PORT} to access the application`);
});