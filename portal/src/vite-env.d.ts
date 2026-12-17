/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Non-secret base URL of the Owner API, e.g. http://127.0.0.1:8000 */
  readonly VITE_API_BASE_URL?: string;
}
