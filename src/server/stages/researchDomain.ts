import { ContentBrief, ResearchPack } from "../../shared/workflowSchema";
import { defaultResearchProvider, ResearchProvider } from "../services/researchProvider";

export async function researchDomain(
  brief: ContentBrief,
  provider: ResearchProvider = defaultResearchProvider
): Promise<ResearchPack> {
  const query = `${brief.topic} PPT automation editable presentation workflow`;
  return provider(query);
}
