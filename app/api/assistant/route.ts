import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/lib/auth/api";
import { generateTravelInsights, type AssistantPageContext } from "@/lib/domain/assistant";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  question: z.string().trim().min(1, "Please enter a question.").max(600),
  pageContext: z
    .object({
      pathname: z.string().max(200),
      pageLabel: z.string().max(100),
      groupId: z.string().max(100).optional(),
      planTrip: z
        .object({
          originLabel: z.string().optional(),
          destinationLabel: z.string().optional(),
          distanceMeters: z.number().optional(),
          durationSeconds: z.number().optional(),
          selectedMode: z.string().optional(),
          passengers: z.number().optional(),
          filteredOutModes: z.array(z.string()).optional(),
          options: z
            .array(
              z.object({
                mode: z.string(),
                label: z.string(),
                distanceMeters: z.number(),
                durationSeconds: z.number(),
                trafficLabel: z.string(),
                co2Kg: z.number(),
                coGrams: z.number(),
                noxGrams: z.number(),
                pm25Grams: z.number(),
                pm10Grams: z.number(),
                vocGrams: z.number(),
                cost: z.number(),
                currency: z.string(),
                energyOrFuelUsed: z.number(),
                energyUnit: z.string(),
              }),
            )
            .optional(),
        })
        .optional(),
    })
    .optional(),
});

export async function POST(request: NextRequest) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Please enter a valid question." }, { status: 400 });
  }

  const response = await generateTravelInsights(
    auth.user.id,
    parsed.data.question,
    parsed.data.pageContext as AssistantPageContext | undefined,
  );
  return NextResponse.json(response);
}
