/**
 * Test New Gemini API Key
 */

const NEW_API_KEY = 'AIzaSyAVNAoBuMYZUDCdqRunbhGQwe_YhqH1ipY';

async function testNewKey() {
  try {
    console.log('🧪 Testing NEW Gemini API Key...');
    console.log(`📝 Key: ${NEW_API_KEY.substring(0, 15)}...`);
    console.log('🔧 Model: gemini-2.0-flash\n');

    const url = `https://generativelanguage.googleapis.com/v1/models/gemini-2.0-flash:generateContent?key=${NEW_API_KEY}`;
    
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [{ text: 'Say "Hello! The new API key works perfectly!" in one sentence.' }]
        }]
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.log(`❌ FAILED (${response.status})`);
      console.log(`Error: ${errorText}`);
      return false;
    }

    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    
    if (text) {
      console.log(`✅ SUCCESS! New API key works!\n`);
      console.log('📨 Response from Gemini:');
      console.log('─'.repeat(60));
      console.log(text);
      console.log('─'.repeat(60));
      console.log('\n🎉 Your new API key is ACTIVE and working!\n');
      return true;
    } else {
      console.log(`⚠️ No text in response`);
      return false;
    }
    
  } catch (error) {
    console.log(`❌ ERROR: ${error.message}`);
    return false;
  }
}

testNewKey();
