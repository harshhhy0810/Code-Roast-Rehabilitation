const { app } = require('@azure/functions');
const { AzureOpenAI } = require('openai');
const sdk = require('microsoft-cognitiveservices-speech-sdk');

app.http('roast', {
  methods: ['POST'],
  authLevel: 'anonymous',
  handler: async (request, context) => {
    try {
      const body = await request.json();
      let codeSnippet = body.codeSnippet || "";
      const imageBase64 = body.imageBase64;

      // 1. Process Image with Azure Vision AI if provided
      if (imageBase64 && process.env.AZURE_VISION_ENDPOINT && process.env.AZURE_VISION_KEY) {
        context.log("Processing image with Azure Vision AI OCR...");
        try {
          const visionEndpoint = process.env.AZURE_VISION_ENDPOINT.replace(/\/$/, "");
          const ocrUrl = `${visionEndpoint}/vision/v3.2/ocr?language=unk&detectOrientation=true`;

          // Clean base64 string
          const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, "");
          const imageBuffer = Buffer.from(base64Data, 'base64');

          const ocrResponse = await fetch(ocrUrl, {
            method: 'POST',
            headers: {
              'Ocp-Apim-Subscription-Key': process.env.AZURE_VISION_KEY,
              'Content-Type': 'application/octet-stream'
            },
            body: imageBuffer
          });

          if (ocrResponse.ok) {
            const ocrData = await ocrResponse.json();
            const extractedLines = [];
            
            if (ocrData.regions) {
              for (const region of ocrData.regions) {
                for (const line of region.lines) {
                  extractedLines.push(line.words.map(w => w.text).join(' '));
                }
              }
            }

            const extractedText = extractedLines.join('\n');
            if (extractedText.trim()) {
              context.log("Successfully extracted text from image via Vision AI!");
              codeSnippet = extractedText;
            } else {
              context.log("Vision AI found no text in the image.");
            }
          } else {
            const errText = await ocrResponse.text();
            context.error("Vision AI OCR API Error:", errText);
          }
        } catch (visionErr) {
          context.error("Vision AI processing exception:", visionErr);
        }
      }

      // Check if we have code from either text input or OCR
      if (!codeSnippet.trim()) {
        return { 
          status: 400, 
          jsonBody: { error: 'No readable code found in text input or image. Please paste code or upload a clearer screenshot.' } 
        };
      }

      // 2. Azure OpenAI Call
      const client = new AzureOpenAI({
        endpoint: process.env.AZURE_OPENAI_ENDPOINT,
        apiKey: process.env.AZURE_OPENAI_KEY,
        apiVersion: process.env.AZURE_OPENAI_API_VERSION,
        deployment: process.env.AZURE_OPENAI_DEPLOYMENT
      });

      const prompt = `You are a savage yet brilliant senior developer. 
Analyze this code snippet.
Output JSON format ONLY with these exact keys:
1. "roast": A short, witty, funny 2-sentence roast of the code.
2. "refactoredCode": The clean, modern, refactored version of the code.
3. "explanation": 2 short bullet points on why the refactored version is better.
4. "badge": A fun developer title/badge (e.g., "Upgraded from Spaghetti Dev to ES6 Master").

Code:
${codeSnippet}`;

      const aiResponse = await client.chat.completions.create({
        messages: [{ role: 'user', content: prompt }],
        max_completion_tokens: 1500,
        response_format: { type: "json_object" }
      });

      const resultText = aiResponse.choices[0]?.message?.content || '{}';
      const parsedData = JSON.parse(resultText);

      // 3. Azure Speech AI Call
      let audioBase64 = null;
      if (process.env.AZURE_SPEECH_KEY && process.env.AZURE_SPEECH_REGION) {
        try {
          const speechConfig = sdk.SpeechConfig.fromSubscription(
            process.env.AZURE_SPEECH_KEY, 
            process.env.AZURE_SPEECH_REGION
          );
          speechConfig.speechSynthesisVoiceName = "en-US-GuyNeural";
          const synthesizer = new sdk.SpeechSynthesizer(speechConfig, null);

          audioBase64 = await new Promise((resolve) => {
            synthesizer.speakTextAsync(
              parsedData.roast || "Your code speaks for itself.",
              (result) => {
                if (result.reason === sdk.ResultReason.SynthesizingAudioCompleted) {
                  const buffer = Buffer.from(result.audioData);
                  resolve(buffer.toString('base64'));
                } else {
                  resolve(null);
                }
                synthesizer.close();
              },
              (err) => {
                context.error("Speech error:", err);
                resolve(null);
                synthesizer.close();
              }
            );
          });
        } catch (speechErr) {
          context.error("Speech synthesis failed:", speechErr);
        }
      }

      return {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        jsonBody: {
          extractedCode: codeSnippet,
          roast: parsedData.roast,
          refactoredCode: parsedData.refactoredCode,
          explanation: parsedData.explanation,
          badge: parsedData.badge,
          audioData: audioBase64
        }
      };

    } catch (error) {
      context.error('Error handling roast request:', error);
      return { status: 500, jsonBody: { error: 'Failed to generate roast.' } };
    }
  }
});