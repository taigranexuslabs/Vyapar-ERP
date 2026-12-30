/// <reference types="vite/client" />

interface Window {
  electronAPI?: {
    checkForUpdates: () => Promise<void>
  }
}
