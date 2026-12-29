import { describe, expect, it } from 'vitest'
import { clearMacOSTestFeed, type TestFeedStore } from '../scripts/clear-macos-test-feed.ts'

function store(keys: string[], options: { ignoresPrefix?: boolean; keepsObjects?: boolean } = {}) {
  const objects = new Set(keys)
  const removed: string[] = []
  const bucket: TestFeedStore = {
    list: async prefix => [...objects]
      .filter(key => options.ignoresPrefix === true || key.startsWith(prefix))
      .map(key => ({ key, size: 1 })),
    remove: async (key) => {
      removed.push(key)
      if (options.keepsObjects !== true) objects.delete(key)
    },
  }
  return { bucket, objects, removed }
}

const FEED = ['tbelt-code/macos-test/bin/mac-arm64/app.zip', 'tbelt-code/macos-test/feeds/mac-arm64/nightly-mac.yml']
const RELEASES = ['dsh-desk/feeds/mac-arm64/nightly-mac.yml', 'tbelt-code/macos-tests/other.zip']

describe('clearing the macOS test feed', () => {
  it('deletes the feed and keeps every other object', async () => {
    const { bucket, objects } = store([...FEED, ...RELEASES])
    expect(await clearMacOSTestFeed(bucket)).toEqual(FEED)
    expect([...objects]).toEqual(RELEASES)
  })

  it('reports nothing deleted when the feed is already gone', async () => {
    expect(await clearMacOSTestFeed(store(RELEASES).bucket)).toEqual([])
  })

  it('deletes nothing when the store lists a key outside the feed', async () => {
    const { bucket, removed } = store([...FEED, ...RELEASES], { ignoresPrefix: true })
    await expect(clearMacOSTestFeed(bucket)).rejects.toThrow('outside tbelt-code/macos-test/; nothing was deleted')
    expect(removed).toEqual([])
  })

  it('fails when objects remain', async () => {
    await expect(clearMacOSTestFeed(store(FEED, { keepsObjects: true }).bucket)).rejects.toThrow('2 objects remain')
  })
})
