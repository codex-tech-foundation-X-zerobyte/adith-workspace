import 'server-only';
import { MongoClient } from 'mongodb';

// Backend-only MongoDB dual-write for giveaway events + leaderboard.
// Supabase is written first by the caller and remains source of truth.
// These writes are best-effort: they NEVER throw into the request path.
// Disabled unless MONGODB_DUAL_WRITE=true AND MONGODB_URI set.
// Env: MONGODB_URI (workspace_service user), MONGODB_DB=workspace (default).
// No name/email/phone/image ever reaches MongoDB — only a sha256 email ref.

import {
  buildGiveawayEventDoc,
  buildLeaderboardDoc,
  mongoDualWriteEnabled,
  type GiveawayEventType,
} from './mongo-giveaway-core';
export { sanitizeLogValue, mongoDualWriteEnabled, hashEmailRef } from './mongo-giveaway-core';

let clientPromise: Promise<MongoClient> | null = null;
function getClient(uri: string): Promise<MongoClient> {
  if (!clientPromise) {
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 3000, maxPoolSize: 5 });
    clientPromise = client.connect().catch((err) => { clientPromise = null; throw err; });
  }
  return clientPromise;
}

type Writer = (collection: string, doc: Record<string, unknown>, upsertKey?: string) => Promise<unknown>;

async function writeMongo(
  collection: string,
  doc: Record<string, unknown>,
  env: NodeJS.ProcessEnv,
  write?: Writer,
  upsertKey?: string,
): Promise<{ written: boolean; reason?: string }> {
  if (!mongoDualWriteEnabled(env)) return { written: false, reason: 'disabled' };
  try {
    if (write) {
      await write(collection, doc, upsertKey);
    } else {
      const client = await getClient(env.MONGODB_URI as string);
      const coll = client.db(env.MONGODB_DB || 'workspace').collection(collection);
      if (upsertKey) {
        await coll.updateOne({ [upsertKey]: doc[upsertKey] }, { $set: doc }, { upsert: true });
      } else {
        await coll.insertOne(doc);
      }
    }
    return { written: true };
  } catch (err) {
    console.warn(`[mongo dual-write] ${collection} failed: ${err instanceof Error ? err.message : 'unknown'}`);
    return { written: false, reason: 'error' };
  }
}

export async function dualWriteGiveawayEvent(
  event: GiveawayEventType,
  email: string,
  metadata: Record<string, unknown> = {},
  env: NodeJS.ProcessEnv = process.env,
  write?: Writer,
): Promise<{ written: boolean; reason?: string }> {
  return writeMongo('workspace_giveaway_events', buildGiveawayEventDoc(event, email, metadata), env, write);
}

export async function dualWriteLeaderboardSnapshot(
  email: string,
  points: number,
  env: NodeJS.ProcessEnv = process.env,
  write?: Writer,
): Promise<{ written: boolean; reason?: string }> {
  return writeMongo('leaderboard', buildLeaderboardDoc(email, points), env, write, 'user_ref');
}
