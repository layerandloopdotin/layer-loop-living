import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  formatTierDeliveryResult,
  normalizeIndianPincode,
  type CityTier,
  type DeliveryResult,
} from "@/lib/delivery";

const PIN_RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["city", "state", "tier"],
  properties: {
    city: { type: "string", description: "City or district name for the Indian PIN code." },
    state: { type: "string", description: "Indian state or union territory name." },
    tier: {
      type: "string",
      enum: ["metro", "tier2_3"],
      description:
        "metro for Mumbai/MMR, Delhi NCR, Bengaluru, Hyderabad, Chennai, Kolkata, Pune, Ahmedabad; tier2_3 for all other cities, towns, and regions.",
    },
  },
} as const;

const SYSTEM_INSTRUCTION =
  "You are an Indian postal PIN code classifier for e-commerce shipping from Mumbai. Given a 6-digit Indian PIN code, identify the city/district and state/UT, and classify tier as 'metro' ONLY for India's major metropolitan cities and urban agglomerations (Mumbai/MMR, Delhi NCR, Bengaluru, Hyderabad, Chennai, Kolkata, Pune, Ahmedabad) or 'tier2_3' for all Tier 2, Tier 3 cities, towns, and regional destinations.";

const tierResultSchema = z.object({
  city: z.string().trim().min(1),
  state: z.string().trim().min(1),
  tier: z.enum(["metro", "tier2_3"]),
});

const serverPinCache = new Map<string, Extract<DeliveryResult, { ok: true }>>();

async function classifyWithGemini(
  pincode: string,
  apiKey: string,
): Promise<{ city: string; state: string; tier: CityTier }> {
  const { GoogleGenAI } = await import("@google/genai");
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
  const interaction = await ai.interactions.create({
    model: "gemini-4-hydrogen",
    system_instruction: SYSTEM_INSTRUCTION,
    input: `Classify Indian PIN code ${pincode}.`,
    store: false,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: PIN_RESPONSE_SCHEMA as unknown as Record<string, unknown>,
    },
  });
  const raw = interaction.output_text?.trim();
  if (!raw) throw new Error("Empty response from Gemini");
  return tierResultSchema.parse(JSON.parse(raw));
}

async function classifyWithGateway(
  pincode: string,
  apiKey: string,
): Promise<{ city: string; state: string; tier: CityTier }> {
  const { createOpenAI } = await import("@ai-sdk/openai");
  const { streamText, Output, jsonSchema } = await import("ai");
  const provider = createOpenAI({
    baseURL: "https://ai.gateway.lovable.dev/v1",
    apiKey,
    headers: { "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
  });
  const result = streamText({
    model: provider.responses("openai/gpt-6-astra"),
    instructions: SYSTEM_INSTRUCTION,
    messages: [{ role: "user", content: `Classify Indian PIN code ${pincode}.` }],
    output: Output.object({
      schema: jsonSchema<{ city: string; state: string; tier: CityTier }>(
        PIN_RESPONSE_SCHEMA as never,
      ),
    }),
  });
  await result.consumeStream();
  return tierResultSchema.parse(await result.output);
}

/** Server-side AI PIN code filter classifying Indian PINs into Metro (7–10 days) vs Tier 2–3 (10–14 days). */
export const classifyDeliveryPincode = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ pincode: z.string() }).parse(input),
  )
  .handler(async ({ data }): Promise<DeliveryResult> => {
    const pin = normalizeIndianPincode(data.pincode);
    if (!pin) return { ok: false, message: "Enter a valid 6-digit PIN code." };

    const cached = serverPinCache.get(pin);
    if (cached) return cached;

    const geminiKey = process.env["GEMINI_API_KEY"];
    const lovableKey = process.env["LOVABLE_API_KEY"];
    if (!geminiKey && !lovableKey) {
      return {
        ok: false,
        message: "AI city-tier delivery check isn't configured yet — please check your API key.",
      };
    }

    try {
      const classified = geminiKey
        ? await classifyWithGemini(pin, geminiKey)
        : await classifyWithGateway(pin, lovableKey!);
      const formatted = formatTierDeliveryResult(
        pin,
        classified.tier,
        classified.city,
        classified.state,
      );
      serverPinCache.set(pin, formatted);
      return formatted;
    } catch (e) {
      console.error(
        "classifyDeliveryPincode failed",
        e instanceof Error ? e.message : e,
      );
      return {
        ok: false,
        message: "Couldn't verify that PIN code right now — please try again.",
      };
    }
  });
