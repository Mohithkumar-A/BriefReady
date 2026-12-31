import { BriefReadyApp } from "@/components/BriefReadyApp";
import { aiEnabled } from "@/server/ai";

export default function HomePage() {
  // Only the provider's name reaches the page, so people know who reads their text.
  const reader = aiEnabled() ? process.env.AI_PROVIDER_NAME || "an AI provider" : null;
  return <BriefReadyApp reader={reader} />;
}
