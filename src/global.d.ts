import type { API } from './preload/index'

declare global {
  interface Window {
    electron: API
  }
}

declare module '*.png?asset' {
  const src: string
  export default src
}

export {}
