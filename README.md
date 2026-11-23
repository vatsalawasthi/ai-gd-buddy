# AI GD Buddy

[![Next.js](https://img.shields.io/badge/Next.js-14-black?logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0-blue?logo=typescript)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/TailwindCSS-3.4-38bdf8?logo=tailwindcss)](https://tailwindcss.com/)
[![MongoDB Atlas](https://img.shields.io/badge/MongoDB-Atlas-47a248?logo=mongodb)](https://www.mongodb.com/atlas)
[![Gemini API](https://img.shields.io/badge/Google-Gemini_API-8e75ff?logo=google)](https://ai.google.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

> **Practice Smarter. Speak Better. Lead Discussions.**  
> An AI-powered Group Discussion practice platform designed for college students and job seekers preparing for campus placements, interviews, and competitive recruitment rounds.

---

## 🚀 Key Features

- **Multi-Persona AI Simulator**: Practice discussions with 2–5 AI participants exhibiting distinct behavioral archetypes (*Analytical Speaker, Confident Initiator, Critical Thinker, Balanced Mediator*).
- **Voice-Enabled Room**: Real-time microphone input via Web Speech API and text-to-speech audio synthesis for realistic, interactive discussion flow.
- **7-Pillar Evaluation Rubric**: Automated post-session scoring across Communication (20%), Content (20%), Confidence (15%), Listening (15%), Leadership (10%), Participation (10%), and Fluency (10%).
- **"What You Could Have Said Instead"**: Extracts spoken arguments from the transcript and provides executive, high-scoring alternative rephrasings.
- **Recording Analyzer**: Upload offline audio recordings (MP3/WAV/M4A) of campus mock GDs for automated speech-to-text transcription, speaker diarization, and candidate evaluation.
- **Topic Library & AI Generator**: Curated placement topics across AI, Tech, Business, and Economy with pre-built arguments and on-demand AI topic generation.
- **Student Dashboard**: Recharts-powered progress graphs, category proficiency radar, and actionable feedback history.

---

## 🛠️ Tech Stack

- **Frontend**: Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, Lucide Icons, Recharts
- **Backend**: Next.js Serverless Route Handlers, Node.js
- **Database & Auth**: MongoDB Atlas with Mongoose ODM, JWT authentication with bcrypt & HTTP-only cookies
- **AI & Speech**: Google Gemini API (`@google/generative-ai`), Web Speech API (SpeechRecognition & SpeechSynthesis)
- **Deployment**: Vercel (Frontend), Render (Backend service), MongoDB Atlas (Database)

---

## ⚡ Quick Start

### 1. Clone the Repository
```bash
git clone https://github.com/vatsalawasthi/ai-gd-buddy.git
cd ai-gd-buddy
npm install
```

### 2. Configure Environment Variables
Create a `.env.local` file in the root directory:
```env
MONGODB_URI=mongodb+srv://<username>:<password>@cluster0.mongodb.net/ai_gd_buddy?retryWrites=true&w=majority
MONGODB_DB_NAME=ai_gd_buddy
AUTH_SECRET=your_secure_jwt_secret_key_minimum_32_characters
GEMINI_API_KEY=your_google_gemini_api_key
```

### 3. Seed GD Topics
```bash
npm run seed
```

### 4. Run the Application
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🧪 Testing

Run the automated test suite verifying auth, turn orchestration, weighted scoring calculations, and audio diarization:
```bash
npm test
```

---

## 📜 Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start development server on port 3000 |
| `npm run build` | Build optimized production bundle |
| `npm start` | Start production server |
| `npm test` | Run test suite (18 unit & integration tests) |
| `npm run seed` | Seed curated placement topics into MongoDB |
| `npm run create-admin` | Create or promote an admin account |

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).
