// API base URL
const API_BASE = 'http://localhost:3000/api';

// DOM Elements
const chatMessages = document.getElementById('chat-messages');
const userInput = document.getElementById('user-input');
const logsBody = document.getElementById('logs-body');
const totalConversations = document.getElementById('total-conversations');
const errorRate = document.getElementById('error-rate');
const avgResponseTime = document.getElementById('avg-response-time');
const commonQueries = document.getElementById('common-queries');
const responseStats = document.getElementById('response-stats');

// Initialize application
document.addEventListener('DOMContentLoaded', function() {
    loadLogs();
    loadAnalytics();
    
    // Add enter key support for chat input
    userInput.addEventListener('keypress', function(e) {
        if (e.key === 'Enter') {
            sendMessage();
        }
    });

    // Set default dates for filter
    const today = new Date().toISOString().split('T')[0];
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const sevenDaysAgoStr = sevenDaysAgo.toISOString().split('T')[0];
    
    document.getElementById('start-date').value = sevenDaysAgoStr;
    document.getElementById('end-date').value = today;
});

// Send message to chatbot
async function sendMessage() {
    const message = userInput.value.trim();
    if (!message) return;

    // Add user message to chat
    addMessageToChat(message, 'user');
    userInput.value = '';
    userInput.disabled = true;

    // Add loading indicator
    const loadingDiv = document.createElement('div');
    loadingDiv.className = 'message bot-message';
    loadingDiv.id = 'loading-message';
    loadingDiv.textContent = 'Thinking...';
    chatMessages.appendChild(loadingDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;

    try {
        const response = await fetch(`${API_BASE}/chat`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ message })
        });

        const data = await response.json();
        
        // Remove loading indicator
        const loadingMessage = document.getElementById('loading-message');
        if (loadingMessage) {
            loadingMessage.remove();
        }
        
        // Add bot response to chat
        addMessageToChat(data.response, 'bot', data.hasError);
        
        // Refresh logs and analytics
        loadLogs();
        loadAnalytics();
        
    } catch (error) {
        // Remove loading indicator
        const loadingMessage = document.getElementById('loading-message');
        if (loadingMessage) {
            loadingMessage.remove();
        }
        
        addMessageToChat('Error: Failed to connect to the server. Please check if the server is running.', 'bot', true);
        console.error('Error sending message:', error);
    } finally {
        userInput.disabled = false;
        userInput.focus();
    }
}

// Add message to chat interface
function addMessageToChat(message, sender, isError = false) {
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${sender}-message ${isError ? 'error-message' : ''}`;
    
    // Format the message with line breaks
    const formattedMessage = message.replace(/\n/g, '<br>');
    messageDiv.innerHTML = formattedMessage;
    
    chatMessages.appendChild(messageDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

// Load conversation logs
async function loadLogs() {
    try {
        const response = await fetch(`${API_BASE}/logs`);
        const logs = await response.json();
        displayLogs(logs);
    } catch (error) {
        console.error('Error loading logs:', error);
        showNotification('Failed to load logs', 'error');
    }
}

// Display logs in table
function displayLogs(logs) {
    logsBody.innerHTML = '';
    
    if (logs.length === 0) {
        const row = document.createElement('tr');
        row.innerHTML = `<td colspan="5" style="text-align: center;">No conversation logs found</td>`;
        logsBody.appendChild(row);
        return;
    }
    
    logs.forEach(log => {
        const row = document.createElement('tr');
        
        const timestamp = new Date(log.timestamp).toLocaleString();
        const status = log.hasError ? 
            `<span class="status-error">Error</span>` : 
            `<span class="status-success">Success</span>`;
        
        // Truncate long messages for display
        const displayQuery = log.userQuery.length > 50 ? 
            log.userQuery.substring(0, 50) + '...' : log.userQuery;
        const displayResponse = log.botResponse.length > 80 ? 
            log.botResponse.substring(0, 80) + '...' : log.botResponse;
        
        row.innerHTML = `
            <td>${timestamp}</td>
            <td title="${escapeHtml(log.userQuery)}">${escapeHtml(displayQuery)}</td>
            <td title="${escapeHtml(log.botResponse)}">${escapeHtml(displayResponse)}</td>
            <td>${log.responseTime}ms</td>
            <td>${status}</td>
        `;
        
        logsBody.appendChild(row);
    });
}

// Load analytics data
async function loadAnalytics() {
    try {
        const response = await fetch(`${API_BASE}/analytics`);
        const analytics = await response.json();
        displayAnalytics(analytics);
    } catch (error) {
        console.error('Error loading analytics:', error);
        showNotification('Failed to load analytics', 'error');
    }
}

// Display analytics data
function displayAnalytics(analytics) {
    totalConversations.textContent = analytics.totalConversations.toLocaleString();
    errorRate.textContent = `${analytics.errorRate}%`;
    avgResponseTime.textContent = `${Math.round(analytics.avgResponseTime)}ms`;
    
    // Display common queries
    commonQueries.innerHTML = '';
    if (analytics.commonQueries.length === 0) {
        commonQueries.innerHTML = '<li>No queries yet</li>';
    } else {
        analytics.commonQueries.forEach(query => {
            const li = document.createElement('li');
            const displayQuery = query._id.length > 25 ? 
                query._id.substring(0, 25) + '...' : query._id;
            li.innerHTML = `
                <span title="${escapeHtml(query._id)}">${escapeHtml(displayQuery)}</span>
                <span>${query.count}</span>
            `;
            commonQueries.appendChild(li);
        });
    }
    
    // Display response time stats
    const stats = analytics.responseTimeStats;
    responseStats.innerHTML = `
        <p><strong>Min:</strong> ${stats.minTime ? Math.round(stats.minTime) + 'ms' : 'N/A'}</p>
        <p><strong>Max:</strong> ${stats.maxTime ? Math.round(stats.maxTime) + 'ms' : 'N/A'}</p>
        <p><strong>Average:</strong> ${stats.avgTime ? Math.round(stats.avgTime) + 'ms' : 'N/A'}</p>
    `;
}

// Filter logs by date range
async function filterLogs() {
    const startDate = document.getElementById('start-date').value;
    const endDate = document.getElementById('end-date').value;
    
    if (!startDate || !endDate) {
        showNotification('Please select both start and end dates', 'warning');
        return;
    }
    
    try {
        const response = await fetch(`${API_BASE}/logs/filter?startDate=${startDate}&endDate=${endDate}`);
        const logs = await response.json();
        displayLogs(logs);
        showNotification(`Filtered ${logs.length} logs`, 'success');
    } catch (error) {
        console.error('Error filtering logs:', error);
        showNotification('Failed to filter logs', 'error');
    }
}

// Clear date filter
function clearFilter() {
    document.getElementById('start-date').value = '';
    document.getElementById('end-date').value = '';
    loadLogs();
    showNotification('Filter cleared', 'success');
}

// Clear all logs (for testing)
async function clearAllLogs() {
    if (!confirm('Are you sure you want to clear all logs? This action cannot be undone.')) {
        return;
    }
    
    try {
        const response = await fetch(`${API_BASE}/logs`, {
            method: 'DELETE'
        });
        const result = await response.json();
        showNotification(result.message, 'success');
        loadLogs();
        loadAnalytics();
    } catch (error) {
        console.error('Error clearing logs:', error);
        showNotification('Failed to clear logs', 'error');
    }
}

// Utility function to escape HTML
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Show notification
function showNotification(message, type = 'info') {
    // Remove existing notification
    const existingNotification = document.querySelector('.notification');
    if (existingNotification) {
        existingNotification.remove();
    }
    
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.textContent = message;
    
    // Add styles for notification
    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        padding: 12px 20px;
        border-radius: 4px;
        color: white;
        font-weight: bold;
        z-index: 1000;
        animation: slideIn 0.3s ease;
    `;
    
    if (type === 'error') {
        notification.style.backgroundColor = '#dc3545';
    } else if (type === 'success') {
        notification.style.backgroundColor = '#28a745';
    } else if (type === 'warning') {
        notification.style.backgroundColor = '#ffc107';
        notification.style.color = '#212529';
    } else {
        notification.style.backgroundColor = '#17a2b8';
    }
    
    document.body.appendChild(notification);
    
    // Auto remove after 3 seconds
    setTimeout(() => {
        notification.remove();
    }, 3000);
}

// Add this function to display response source
function addMessageToChat(message, sender, isError = false, source = 'mock') {
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${sender}-message ${isError ? 'error-message' : ''}`;
    
    // Format the message with source indicator
    const formattedMessage = message.replace(/\n/g, '<br>');
    const sourceBadge = source === 'cohere' ? 
        '<span class="source-badge cohere-badge">Cohere</span>' : 
        '<span class="source-badge mock-badge">Mock</span>';
    
    messageDiv.innerHTML = `
        <div class="message-content">${formattedMessage}</div>
        <div class="message-meta">
            ${sourceBadge}
            <span class="message-time">${new Date().toLocaleTimeString()}</span>
        </div>
    `;
    
    chatMessages.appendChild(messageDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

// Update the sendMessage function to handle source
async function sendMessage() {
    const message = userInput.value.trim();
    if (!message) return;

    // Add user message to chat
    addMessageToChat(message, 'user');
    userInput.value = '';
    userInput.disabled = true;

    // Add loading indicator
    const loadingDiv = document.createElement('div');
    loadingDiv.className = 'message bot-message loading-message';
    loadingDiv.id = 'loading-message';
    loadingDiv.innerHTML = `
        <div class="message-content">Thinking...</div>
        <div class="message-meta">
            <span class="source-badge loading-badge">Processing</span>
        </div>
    `;
    chatMessages.appendChild(loadingDiv);
    chatMessages.scrollTop = chatMessages.scrollHeight;

    try {
        const response = await fetch(`${API_BASE}/chat`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ message })
        });

        const data = await response.json();
        
        // Remove loading indicator
        const loadingMessage = document.getElementById('loading-message');
        if (loadingMessage) {
            loadingMessage.remove();
        }
        
        // Add bot response to chat with source
        addMessageToChat(data.response, 'bot', data.hasError, data.source);
        
        // Refresh logs and analytics
        loadLogs();
        loadAnalytics();
        
    } catch (error) {
        // Remove loading indicator
        const loadingMessage = document.getElementById('loading-message');
        if (loadingMessage) {
            loadingMessage.remove();
        }
        
        addMessageToChat('Error: Failed to connect to the server. Please check if the server is running.', 'bot', true, 'error');
        console.error('Error sending message:', error);
    } finally {
        userInput.disabled = false;
        userInput.focus();
    }
}

// Add CSS for notification animation
const style = document.createElement('style');
style.textContent = `
    @keyframes slideIn {
        from { transform: translateX(100%); opacity: 0; }
        to { transform: translateX(0); opacity: 1; }
    }
`;
document.head.appendChild(style);