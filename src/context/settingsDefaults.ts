/**
 * The shape of the saved settings and their starting values.
 *
 * Saved settings from older versions can hold extra fields. They are ignored, and a
 * missing field gets its value from `defaultSettings`, so any new field needs a default
 * here or must be optional.
 */
import { ApiDir } from '../types';
import { DEFAULT_API_DIR } from '../services/api/config';
import type { CurrencyCode } from '../utils/currency';
import type { LanguageCode } from '../i18n';
import { DEFAULT_MCP_SOURCES, DEFAULT_MODEL_SOURCES, DEFAULT_SKILL_SOURCES } from '../services/sources/entitySources';

export interface Settings {
  apiConfig: ApiDir;
  minDownloadsBypass: number;
  autoRefresh: {
    enabled: boolean;
    interval: number;
    unit: 'minutes' | 'hours' | 'days';
  };
  systemPrompt: string;
  currency: CurrencyCode;
  showCostValidation: boolean;
  autoMergeDuplicates: boolean;
  /** Rows per page on the Models tab when the app starts. 0 or null: show all. */
  defaultPageSize: number | null;
  /** Memory of the user's graphics card (on a Mac: all memory), in GB. Null: not set. Read by utils/memoryFit. */
  memoryGb?: number | null;
  showImportToast: boolean;
  showConsoleButton: boolean;
  // Preferred model provider for validation
  preferredModelProvider: string | null;
  /** Model sources, keyed by EntitySource.key, plus the local Ollama discovery switch. */
  dataSources: {
    [key: string]: boolean;
    localDiscovery: boolean;
  };
  // MCP server data-source toggles (keyed by EntitySource.key)
  mcpSources: Record<string, boolean>;
  // Skill data-source toggles (keyed by EntitySource.key)
  skillSources: Record<string, boolean>;
  // External API keys (user-provided)
  artificialAnalysisApiKey: string;
  gitHubToken: string;  // Optional: For higher GitHub API rate limits
  glamaApiKey: string;  // Required for the Glama MCP source (glama.ai/settings/api-keys)
  replicateApiKey: string;  // Required for the Replicate model source (replicate.com/account/api-tokens)
  bedrockApiKey: string;  // Required for the AWS Bedrock model source (an Amazon Bedrock API key)
  incrementalSync: boolean;  // Only fetch what changed since each source's last successful sync (full refresh every 14 days)
  /** Send Chinese, Japanese and Korean model texts to Google Translate during a sync. */
  translateWithGoogle: boolean;
  // UI preferences
  language: LanguageCode;
  // Corporate safety settings
  enableNSFWFiltering: boolean;
  logNSFWAttempts: boolean; // Log NSFW attempts for compliance
  customNSFWKeywords: string[]; // User-defined NSFW keywords
  // Ignored models (prevent re-sync after deletion)
  ignoredModels: string[];
  /** Same as ignoredModels, for the MCP servers and Skills lists (record ids). */
  ignoredMcpServers?: string[];
  ignoredSkills?: string[];
  /** Paid AI use during a sync. Both are off until the user switches them on. */
  aiSafetyCheck?: boolean;
  aiDiscoveryEnabled?: boolean;
  // System state
  configVersion: number;
}

/** The setup wizard opens once for settings saved by an older version. */
export const LATEST_CONFIG_VERSION = 2;

export const defaultSettings: Settings = {
  apiConfig: DEFAULT_API_DIR,
  minDownloadsBypass: 500,
  autoRefresh: {
    enabled: false,
    interval: 24,
    unit: 'hours'
  },
  systemPrompt: "",
  currency: 'USD',
  showCostValidation: true,
  autoMergeDuplicates: true,
  defaultPageSize: 50,
  showImportToast: true,
  showConsoleButton: false,
  preferredModelProvider: null,
  dataSources: { ...DEFAULT_MODEL_SOURCES, localDiscovery: true },
  mcpSources: { ...DEFAULT_MCP_SOURCES },
  skillSources: { ...DEFAULT_SKILL_SOURCES },
  artificialAnalysisApiKey: "",
  gitHubToken: "",
  glamaApiKey: "",
  replicateApiKey: "",
  bedrockApiKey: "",
  incrementalSync: true,
  translateWithGoogle: false,
  language: 'en',
  // Corporate safety settings
  enableNSFWFiltering: true, // Enabled by default for corporate use
  logNSFWAttempts: true, // Log NSFW attempts for compliance
  customNSFWKeywords: [],
  ignoredModels: [],
  aiSafetyCheck: false,
  aiDiscoveryEnabled: false,
  configVersion: 1, // Default to 1 (pre-Ollama update)
};
