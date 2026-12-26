import { searchPlaces, type Place } from "@/lib/providers/tomtom";

export type { Place };

export async function geocode(query: string): Promise<Place[]> {
  return searchPlaces(query);
}
