import { calculateHotScore } from "../scoring";
import { translateToChinese } from "../translator";
import type { CandidateInput, SourceReply, Topic } from "../types";

interface XPost {
  id: string;
  text: string;
  author_id?: string;
  created_at?: string;
  lang?: string;
  public_metrics?: {
    like_count?: number;
    retweet_count?: number;
    reply_count?: number;
    impression_count?: number;
  };
}

interface XUser {
  id: string;
  name: string;
  username: string;
  verified?: boolean;
  verified_type?: string;
}

interface XSearchResponse {
  data?: XPost[];
  includes?: { users?: XUser[] };
  errors?: Array<{ detail?: string }>;
}

const DEFAULT_QUERY =
  "(AI OR GPU OR chip OR open-source OR gaming OR Steam OR PlayStation OR Xbox OR Nintendo OR patch) -is:retweet -is:reply";

function topicFor(text: string): Topic {
  return /(gaming|game|steam|playstation|xbox|nintendo|patch|dlc|esports)/i.test(text)
    ? "gaming"
    : "tech";
}

function metricsFor(post: XPost) {
  return {
    likes: post.public_metrics?.like_count ?? 0,
    reposts: post.public_metrics?.retweet_count ?? 0,
    replies: post.public_metrics?.reply_count ?? 0,
    views: post.public_metrics?.impression_count ?? 0,
  };
}

async function searchX(query: string, maxResults = 20) {
  const token = process.env.X_BEARER_TOKEN;
  if (!token) return undefined;
  const params = new URLSearchParams({
    query,
    max_results: String(Math.max(10, Math.min(100, maxResults))),
    "tweet.fields": "created_at,lang,public_metrics,author_id",
    expansions: "author_id",
    "user.fields": "name,username,verified,verified_type",
  });
  const response = await fetch(`https://api.x.com/2/tweets/search/recent?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`X API 返回 ${response.status}`);
  return (await response.json()) as XSearchResponse;
}

async function fetchReplies(postId: string): Promise<SourceReply[]> {
  const payload = await searchX(`conversation_id:${postId} is:reply`, 100);
  if (!payload?.data) return [];
  const users = new Map(payload.includes?.users?.map((user) => [user.id, user]) ?? []);
  const ranked = [...payload.data].sort(
    (a, b) => (b.public_metrics?.like_count ?? 0) - (a.public_metrics?.like_count ?? 0),
  );
  const replies: SourceReply[] = [];
  for (const post of ranked.slice(0, 100)) {
    const user = post.author_id ? users.get(post.author_id) : undefined;
    replies.push({
      id: post.id,
      author: user ? `@${user.username}` : "@unknown",
      originalText: post.text,
      translatedText: post.lang?.toLowerCase().startsWith("zh") ? post.text : undefined,
      engagement: post.public_metrics?.like_count ?? 0,
    });
  }
  return replies;
}

export async function fetchXCandidates(): Promise<CandidateInput[]> {
  const payload = await searchX(process.env.X_SEARCH_QUERY ?? DEFAULT_QUERY, 30);
  if (!payload?.data) return [];
  const users = new Map(payload.includes?.users?.map((user) => [user.id, user]) ?? []);
  const preliminary = payload.data.map((post) => {
    const publishedAt = post.created_at ?? new Date().toISOString();
    const ageMinutes = Math.max(1, (Date.now() - Date.parse(publishedAt)) / 60_000);
    const author = post.author_id ? users.get(post.author_id) : undefined;
    const topic = topicFor(post.text);
    return {
      post,
      author,
      topic,
      score: calculateHotScore({
        metrics: metricsFor(post),
        ageMinutes,
        accountWeight: author?.verified || author?.verified_type ? 1 : 0.65,
        topic,
      }),
    };
  });
  preliminary.sort((a, b) => b.score - a.score);

  const results: CandidateInput[] = [];
  for (const { post, author, topic, score } of preliminary.slice(0, 8)) {
    const translatedText = await translateToChinese(post.text, post.lang ?? "en");
    const replies = await fetchReplies(post.id);
    results.push({
      platform: "x",
      externalId: post.id,
      topic,
      authorName: author?.name ?? "Unknown",
      authorHandle: author ? `@${author.username}` : "@unknown",
      sourceUrl: `https://x.com/${author?.username ?? "i"}/status/${post.id}`,
      title: translatedText.replace(/^【待配置翻译服务】/, "").slice(0, 42),
      originalText: post.text,
      translatedText,
      sourceLanguage: post.lang ?? "en",
      publishedAt: post.created_at ?? new Date().toISOString(),
      score,
      riskLevel: "low",
      riskReasons: [],
      metrics: metricsFor(post),
      replies,
    });
  }
  return results;
}
