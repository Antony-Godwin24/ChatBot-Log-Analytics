const fetch = require('node-fetch');
require('dotenv').config();

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

async function diagnoseAPIKey() {
    console.log('🔍 Diagnosing Gemini API Key...');
    console.log(`API Key: ${GEMINI_API_KEY ? 'Present' : 'Missing'}`);
    
    if (!GEMINI_API_KEY) {
        console.log('❌ No API key found in .env file');
        return;
    }

    // Test 1: Check if API key is valid by listing models
    try {
        console.log('\n🧪 Testing API key validity...');
        const modelsUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${GEMINI_API_KEY}`;
        const response = await fetch(modelsUrl);
        
        if (response.status === 401) {
            console.log('❌ API Key is INVALID (Unauthorized)');
            console.log('💡 Your API key may be:');
            console.log('   - Incorrect');
            console.log('   - Revoked');
            console.log('   - From a different Google Cloud project');
            return;
        }
        
        if (response.status === 403) {
            console.log('❌ API Key is BLOCKED (Forbidden)');
            console.log('💡 Your API key may be:');
            console.log('   - Restricted to specific domains/IPs');
            console.log('   - Missing required permissions');
            console.log('   - From a project with billing disabled');
            return;
        }

        if (response.ok) {
            const data = await response.json();
            console.log('✅ API Key is VALID');
            console.log(`📊 Available models: ${data.models ? data.models.length : 0}`);
            
            if (data.models) {
                console.log('\n🔧 Available Gemini Models:');
                data.models.forEach(model => {
                    if (model.name.includes('gemini')) {
                        console.log(`   - ${model.name} (${model.displayName || 'No display name'})`);
                        console.log(`     Supported methods: ${model.supportedGenerationMethods ? model.supportedGenerationMethods.join(', ') : 'Unknown'}`);
                    }
                });
            }
        } else {
            console.log(`❌ Unexpected response: HTTP ${response.status}`);
        }
    } catch (error) {
        console.log('❌ Network error:', error.message);
    }
}

diagnoseAPIKey();