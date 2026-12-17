# Data Model

Centered around **Posts** rather than raw like events so notes, tags, and AI extractions persist independently of like status.

## IndexedDB Tables (Dexie)

- `posts`: `id` (Tweet ID PK), `text`, `author`, `createdAt`, `conversationId`, `lang`, `media`, `urls`, `contentHash`, `rawData`, `isBookmarked`, `aiExtraction`
- `likes`: `id`, `&postId`, `likedAt` (`null` if source does not provide actual like timestamp), `source` (`x_api | archive | web_capture`), `status` (`active | inactive | unknown`), `firstSeenAt`, `lastSeenAt`
- `authors`: `id`, `username`, `name`, `avatarUrl`, `updatedAt`
- `tags`: `id`, `&name`, `color`, `isAuto`, `createdAt`
- `postTags`: `id` (`postId:tagId`), `postId`, `tagId`
- `notes`: `id`, `&postId`, `content`, `updatedAt`
- `embeddings`: `postId`, `vector`, `model`, `updatedAt`
- `syncJobs`: `id`, `source`, `mode`, `status`, `startedAt`, `finishedAt`, `addedCount`, `updatedCount`, `inactiveCount`, `error`
- `searchHistory`: `id`, `query`, `timestamp`, `resultCount`

## Reconciliation Rules

- **Incremental Sync**: Fetches newest liked tweets and stops once an already-active post is encountered.
- **Full Reconciliation**: Marks missing `x_api` likes as `inactive` **only** when a full scan reaches the natural end (`next_token` is absent) with zero errors.
