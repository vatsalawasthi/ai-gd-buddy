import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { isGeminiConfigured, transcribeAudioWithGemini } from "@/services/ai/gemini";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!isGeminiConfigured()) {
      return NextResponse.json(
        {
          error:
            "Browser speech recognition was blocked and GEMINI_API_KEY is not configured for fallback transcription. Please type your point or use Chrome/Edge.",
        },
        { status: 503 }
      );
    }

    const formData = await req.formData();
    const audioFile = formData.get("audio") as File | null;
    if (!audioFile || audioFile.size === 0) {
      return NextResponse.json({ error: "No audio captured" }, { status: 400 });
    }

    // Limit clip size to 6 MB
    if (audioFile.size > 6 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Audio clip too long. Please keep each turn under 60 seconds." },
        { status: 413 }
      );
    }

    const arrayBuffer = await audioFile.arrayBuffer();
    const base64Audio = Buffer.from(arrayBuffer).toString("base64");
    const mimeType = audioFile.type || "audio/webm";

    const transcript = await transcribeAudioWithGemini(
      base64Audio,
      mimeType,
      (user._id || user.id).toString()
    );

    return NextResponse.json({ transcript });
  } catch (error: any) {
    console.error("[STT Route Error]:", error);
    return NextResponse.json(
      { error: error?.message || "Speech transcription failed" },
      { status: 500 }
    );
  }
}
