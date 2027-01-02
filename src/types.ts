export type Thumbnail = { url: string; width?: number; height?: number };

export type Track = {
  id: string;
  title: string;
  channelTitle: string;
  channelId: string;
  publishedAt: string;
  duration: string;
  categoryId: string;
  embeddable: boolean;
  thumbnails: Record<string, Thumbnail>;
  likeCount?: number;
  commentCount?: number;
};

export type VideoComment = {
  id: string;
  authorName: string;
  avatarUrl?: string;
  text: string;
  publishedAt: string;
  likeCount: number;
};

export type CommentPage = {
  comments: VideoComment[];
  nextPageToken?: string;
};

export type Playlist = {
  id: string;
  title: string;
  description?: string;
  thumbnails: Record<string, Thumbnail>;
};

export type PageKey = "home" | "liked" | "playlists" | "artists" | "search" | "settings" | "privacy" | "terms" | "now-playing";
