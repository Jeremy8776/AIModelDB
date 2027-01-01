import React from 'react';
import { Download } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { MCPServer } from '../../types';
import { openExternalUrl } from '../../utils/electron';
import { bundleDownloads, configFor, ConfigClient, CONFIG_CLIENTS, LaunchOption, launchOptions, runCommand } from '../../utils/mcpConfig';
import { ThemedSelect } from '../ThemedSelect';
import { CommandBlock } from './CommandBlock';

/** True when the panel has anything to show for this server. */
export const hasQuickStart = (server: MCPServer): boolean => launchOptions(server).length > 0 || bundleDownloads(server).length > 0;

/**
 * How to run an MCP server: the plain command, then the config to paste into an agent.
 * The texts come from utils/mcpConfig.ts, which the agent tool get_install_config also uses.
 */
export function McpQuickStart({ server }: { server: MCPServer }) {
    const { t } = useTranslation();
    const [client, setClient] = React.useState<ConfigClient>('claude-code');
    const options = launchOptions(server);
    const clientLabels: Record<ConfigClient, string> = {
        'claude-code': t('mcpDetail.clientClaudeCode', { defaultValue: 'Claude Code (command)' }),
        json: t('mcpDetail.clientJson', { defaultValue: 'Claude Desktop, Cursor and others (JSON)' }),
        vscode: t('mcpDetail.clientVsCode', { defaultValue: 'VS Code (JSON)' }),
    };
    const copyCommand = t('mcpDetail.copyCommand', { defaultValue: 'Copy command' });

    return (
        <div className="space-y-2">
            {bundleDownloads(server).map(({ url, sha256 }) => (
                <div key={url} className="rounded-lg border border-border bg-bg p-2.5 text-xs">
                    <button type="button" onClick={() => openExternalUrl(url)} className="inline-flex items-center gap-1.5 text-accent hover:underline">
                        <Download size={12} /> {t('mcpDetail.downloadBundle', { defaultValue: 'Download bundle (.mcpb)' })}
                    </button>
                    <div dir="ltr" className="mt-1 break-all font-mono text-text-secondary">{url}</div>
                    {sha256 && <div dir="ltr" className="mt-1 break-all font-mono text-[10px] text-text-secondary">SHA-256 {sha256}</div>}
                </div>
            ))}
            {options.map((option, i) => {
                const command = runCommand(option);
                return (
                    <React.Fragment key={`run-${i}`}>
                        {option.setup && <CommandBlock label={t('mcpDetail.runFirst', { defaultValue: 'Run this first' })} text={option.setup} copyLabel={copyCommand} />}
                        {command && <CommandBlock label={option.label} text={command} copyLabel={copyCommand} />}
                        {option.launch.kind !== 'stdio' && (
                            <CommandBlock
                                label={t('mcpDetail.endpoint', { defaultValue: '{{type}} endpoint', type: option.launch.kind.toUpperCase() })}
                                text={option.launch.url}
                                copyLabel={t('mcpDetail.copyAddress', { defaultValue: 'Copy address' })}
                            />
                        )}
                    </React.Fragment>
                );
            })}
            {options.length > 0 && (
                <div className="space-y-2 pt-1">
                    <p className="text-xs leading-relaxed text-text-secondary">
                        {t('mcpDetail.configHelp', { defaultValue: 'To add it to an agent, choose the agent and copy the config. Replace each <NAME> with your own value.' })}
                    </p>
                    <ThemedSelect
                        value={client}
                        onChange={value => setClient(value as ConfigClient)}
                        options={CONFIG_CLIENTS.map(value => ({ value, label: clientLabels[value] }))}
                        ariaLabel={t('mcpDetail.configFor', { defaultValue: 'Config for' })}
                    />
                    {options.map((option, i) => <ConfigBlock key={`config-${i}`} server={server} option={option} client={client} />)}
                </div>
            )}
        </div>
    );
}

function ConfigBlock({ server, option, client }: { server: MCPServer; option: LaunchOption; client: ConfigClient }) {
    const { t } = useTranslation();
    const text = configFor(client, server, option);
    return (
        <div className="space-y-1">
            {text
                ? <CommandBlock label={option.label} text={text} copyLabel={t('mcpDetail.copyConfig', { defaultValue: 'Copy config' })} />
                : <p className="text-xs text-text-secondary">{t('mcpDetail.noSafeCommand', { defaultValue: 'This server has characters that are not safe in a command line. Use the JSON config.' })}</p>}
            {option.optional.length > 0 && (
                <p className="text-[11px] text-text-secondary">
                    {t('mcpDetail.optionalSettings', { defaultValue: 'Optional settings, not included: {{names}}', names: option.optional.join(', ') })}
                </p>
            )}
        </div>
    );
}
