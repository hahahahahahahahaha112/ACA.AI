export type ChatMode = 'chat' | 'code' | 'summarize' | 'web' | 'voice';
export type ThemeMode = 'light' | 'dark' | 'system';
export type MessageType = 'text' | 'image_gen' | 'attachment' | 'system';

export interface AttachmentItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  previewUrl?: string;
  dataBase64?: string;
  kind: 'image' | 'audio' | 'video' | 'document';
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  type?: MessageType;
  text: string;
  timestamp: string;
  createdAt: number;
  mode?: ChatMode;
  attachments?: Omit<AttachmentItem, 'previewUrl' | 'dataBase64'>[];
  imageUrls?: string[];
  progress?: number | null;
  isOfflineLocal?: boolean;
  isError?: boolean;
  isStreaming?: boolean;
}

export interface ChatThread {
  id: string;
  title: string;
  messages: ChatMessage[];
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface AutomationSettings {
  requestTimeoutSec: number;
  allowOfflineFallback: boolean;
  themeMode: ThemeMode;
}

export interface PersistedAcaState {
  version: number;
  schemaVersion: number;
  messages: ChatMessage[];
  threads: ChatThread[];
  activeThreadId: string | null;
  settings: AutomationSettings;
}

export interface DiagnosticLog {
  id: string;
  level: 'info' | 'warning' | 'error';
  message: string;
  timestamp: string;
}

export interface AndroidReleaseInfo {
  appName: string;
  packageId: string;
  versionName: string;
  versionCode: number;
  minSdk: number;
  targetSdk: number;
  compileSdk: number;
  supportedAndroidRange: string;
  abis: string[];
  bundleFileName: string;
  bundleSizeBytes: number;
  bundleSha256: string;
  includedFilesCount: number;
  apkPipeline: {
    universalTarget: string;
    arm64Target: string;
    aabTarget: string;
    offlineFullPackNote: string;
    signingMethod: string;
  };
  compatibilityMatrix: Array<{
    version: string;
    api: string;
    storageBehavior: string;
    permissions: string;
    status: string;
  }>;
  generatedAt: string;
}
