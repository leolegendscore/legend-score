import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const envCandidates = [resolve(__dirname, '.env'), resolve(__dirname, '..', '.env')];

dotenv.config({
  path: envCandidates.find((candidate) => existsSync(candidate)),
});

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

const provider = (process.env.TTS_PROVIDER || 'openai').toLowerCase();

app.get('/api/health', (_, res) => {
  res.json({ ok: true, provider });
});

app.post('/api/tts', async (req, res) => {
  try {
    const { text, voice } = req.body || {};

    if (!text || typeof text !== 'string') {
      return res.status(400).json({ error: 'Falta el campo text' });
    }

    if (provider === 'elevenlabs') {
      const apiKey = process.env.ELEVENLABS_API_KEY;
      const voiceId = voice || process.env.ELEVENLABS_VOICE_ID;

      if (!apiKey || !voiceId) {
        return res.status(500).json({ error: 'Faltan ELEVENLABS_API_KEY o ELEVENLABS_VOICE_ID en .env' });
      }

      const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
        method: 'POST',
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'audio/mpeg',
        },
        body: JSON.stringify({
          text,
          model_id: process.env.ELEVENLABS_MODEL_ID || 'eleven_multilingual_v2',
          voice_settings: {
            stability: 0.45,
            similarity_boost: 0.75,
          },
        }),
      });

      if (!response.ok) {
        const errText = await response.text();
        return res.status(500).send(errText);
      }

      const audioBuffer = Buffer.from(await response.arrayBuffer());
      res.setHeader('Content-Type', 'audio/mpeg');
      return res.send(audioBuffer);
    }

    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: 'Falta OPENAI_API_KEY en .env' });
    }

    const response = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: process.env.OPENAI_TTS_MODEL || 'gpt-4o-mini-tts',
        voice: voice || process.env.OPENAI_TTS_VOICE || 'alloy',
        input: text,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      return res.status(500).send(errText);
    }

    const audioBuffer = Buffer.from(await response.arrayBuffer());
    res.setHeader('Content-Type', 'audio/mpeg');
    return res.send(audioBuffer);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Error generando audio' });
  }
});

const PORT = Number(process.env.PORT || 3001);
app.listen(PORT, () => {
  console.log(`TTS backend escuchando en http://localhost:${PORT}`);
});
