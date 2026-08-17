import type { Topic } from "./types";

const TOPIC_DISPLAY_NAMES: Record<Topic, string> = {
  tech: "科技热点",
  gaming: "游戏热点",
  general: "综合热点",
};

export function topicDisplayName(topic: Topic) {
  return TOPIC_DISPLAY_NAMES[topic];
}
