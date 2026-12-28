import { skiGraph } from "@/lib/data/snapshot";
import { SkiGraphIndex } from "@/lib/routing/graph";

/** Single shared graph index over the committed ski-data snapshot. */
export const graphIndex = new SkiGraphIndex(skiGraph);
