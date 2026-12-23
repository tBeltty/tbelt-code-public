/**
 * Building blocks of a search provider that authenticates with a user API key: the key source, the provider base
 * class, and the JSON request with its failure classification. Only provider packages import this module.
 * @module @deepseek-ai/dsh-web/provider
 */

export { SearchApiKey } from './api-key.ts'
export type { SearchKeySource } from './api-key.ts'
export { KeyedSearchProvider } from './keyed-provider.ts'
export { providerFailureCode, requestProviderJson } from './provider-http.ts'
export type { ProviderFailureCode, ProviderJsonRequest } from './provider-http.ts'
