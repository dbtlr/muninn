import type { ListableR2Bucket } from './r2-bucket.js';

// Deletes every object, so each test starts from an empty bucket whatever
// storage isolation the test runtime provides.
export async function emptyBucket(bucket: ListableR2Bucket): Promise<void> {
  const { objects, truncated } = await bucket.list();
  await Promise.all(objects.map(({ key }) => bucket.delete(key)));
  if (truncated) {
    await emptyBucket(bucket);
  }
}
