import { NextRequest, NextResponse } from "next/server";
import { groqChatText, hasGroqKey } from "@/lib/grading/groqClient";

function cleanFollowup(text: string): string {
  return text.replace(/^["'\s]+|["'\s]+$/g, "").trim();
}

export async function POST(req: NextRequest) {
  const { question, answer } = await req.json();
  if (typeof question !== "string" || typeof answer !== "string" || !answer.trim()) {
    return NextResponse.json({ error: "Question and answer are required." }, { status: 400 });
  }

  const provider = (process.env.AI_PROVIDER || "auto").trim().toLowerCase();
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const useGroq = provider === "groq" || (provider === "auto" && hasGroqKey());

  if (!hasGroqKey() && !hasGemini) {
    return NextResponse.json({ error: "Neither GROQ_API_KEY nor GEMINI_API_KEY is configured." }, { status: 503 });
  }

  const prompt =
    "Write one concise, natural IELTS Speaking Part 3 follow-up question that deepens the discussion. Return only the question. Previous question: " +
    question +
    " Candidate answer: " +
    answer;

  if (useGroq) {
    try {
      const { text } = await groqChatText({
        messages: [
          { role: "system", content: "You are an IELTS Speaking examiner. Return only a single English question." },
          { role: "user", content: prompt },
        ],
        temperature: 0.4,
        maxTokens: 80,
      });
      return NextResponse.json({ question: cleanFollowup(text) });
    } catch (groqErr) {
      if (!(provider === "auto" && hasGemini)) {
        return NextResponse.json(
          { error: groqErr instanceof Error ? groqErr.message : "Could not create follow-up." },
          { status: 502 }
        );
      }
      console.warn("[Part3Followup] Groq failed, falling back to Gemini:", groqErr);
    }
  }

  try {
    const { GoogleGenAI } = await import("@google/genai");
    const ai: any = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const r = await ai.interactions.create({
      model: process.env.GEMINI_MODEL || "gemini-4-hydrogen",
      input: [{ type: "text", text: prompt }],
    });
    return NextResponse.json({ question: cleanFollowup(String(r.output_text || "")) });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Could not create follow-up." },
      { status: 502 }
    );
  }
}
