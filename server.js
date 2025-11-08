// Load environment variables (like your API key) from a .env file
require('dotenv').config();

const express = require('express');
const fetch = require('node-fetch'); // Using node-fetch for CJS compatibility
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors()); // Enable Cross-Origin Resource Sharing
app.use(express.json()); // Parse JSON request bodies
app.use(express.static('.')); // Serve static files (like index.html) from the root directory

// Get the API key from environment variables
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
if (!GEMINI_API_KEY) {
    console.error('Error: GEMINI_API_KEY is not defined.');
    console.log('Please create a .env file and add your API key:');
    console.log('GEMINI_API_KEY=YOUR_API_KEY_HERE');
    process.exit(1); // Stop the server if the key is missing
}

const GEMINI_API_URL = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${GEMINI_API_KEY}`;

// Define the expected JSON schema (same as before)
const responseSchema = {
    "type": "OBJECT",
    "properties": {
        "concerts": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "event_name": { "type": "STRING" },
                    "artists": { "type": "STRING" },
                    "venue": { "type": "STRING" },
                    "date": { "type": "STRING" },
                    "time": { "type": "STRING" }
                },
                "required": ["event_name", "artists", "venue", "date", "time"]
            }
        }
    },
    "required": ["concerts"]
};

// The API endpoint that the frontend will call
app.post('/api/search', async (req, res) => {
    try {
        const { keywords, location } = req.body;

        // --- Construct Prompts for the API ---
        let userQuery = `Find Carnatic concerts.`;
        if (keywords) userQuery += ` Keywords: "${keywords}".`;
        if (location) userQuery += ` Location: "${location}".`;
        userQuery += " Focus on upcoming events if possible.";

        const systemPrompt = `You are a Carnatic concert information assistant. Based on the user's query and live web search results, find and list Carnatic concerts. 
Return a JSON object matching the provided schema.
For each concert, provide the event name, artists, venue, date, and time. 
If a specific detail (e.g., time) is not available from the search results, set its value to "Not specified".
Do not add any conversational text or markdown formatting outside the JSON structure.
If no concerts are found, return an empty "concerts" array.`;

        // --- Construct the API Payload ---
        const payload = {
            contents: [{ 
                parts: [{ text: userQuery }] 
            }],
            tools: [{ 
                "google_search": {} // Enable live web search
            }],
            systemInstruction: {
                parts: [{ text: systemPrompt }]
            },
            generationConfig: {
                responseMimeType: "application/json",
                responseSchema: responseSchema
            }
        };

        // --- Secure API Call from Server ---
        const apiResponse = await fetch(GEMINI_API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!apiResponse.ok) {
            const errorBody = await apiResponse.text();
            console.error('Gemini API Error:', errorBody);
            throw new Error(`API request failed with status ${apiResponse.status}: ${errorBody}`);
        }

        const result = await apiResponse.json();
        
        const candidate = result.candidates?.[0];
        if (!candidate || !candidate.content?.parts?.[0]?.text) {
            throw new Error("Invalid response structure from API.");
        }

        // Extract the JSON text and parse it
        const jsonText = candidate.content.parts[0].text;
        const data = JSON.parse(jsonText);
        const concerts = data.concerts;

        // Extract grounding sources
        let sources = [];
        const groundingMetadata = candidate.groundingMetadata;
        if (groundingMetadata && groundingMetadata.groundingAttributions) {
            sources = groundingMetadata.groundingAttributions
                .map(attr => attr.web)
                .filter(web => web && web.uri && web.title);
        }

        // Send the concerts and sources back to the frontend
        res.json({ concerts, sources });

    } catch (error) {
        console.error('Error in /api/search:', error);
        res.status(500).json({ error: error.message || 'An internal server error occurred.' });
    }
});

// Start the server
app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
    console.log('Your API key is loaded and secure.');
    console.log('Open the URL above in your browser to use the app.');
});