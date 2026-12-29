import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { parseArgs } from 'node:util'
import { expect, it, onTestFinished } from 'vitest'
import { DESKTOP_WEB_ARGUMENTS } from '../src/web-arguments.ts'

async function listen(port: number, host: string): Promise<number> {
  const server: Server = createServer()
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, host, resolve)
  })
  onTestFinished(() => new Promise<void>((resolve) => { server.close(() => { resolve() }) }))
  return (server.address() as AddressInfo).port
}

it('lets several Hosts listen at once on the loopback address', async () => {
  const { values } = parseArgs({ args: [...DESKTOP_WEB_ARGUMENTS],
    options: { 'no-open': { type: 'boolean' }, host: { type: 'string' }, port: { type: 'string' } } })
  expect(values).toEqual({ 'no-open': true, host: '127.0.0.1', port: '0' })
  const ports = [await listen(Number(values.port), values.host!), await listen(Number(values.port), values.host!)]
  expect(new Set(ports).size).toBe(2)
})
