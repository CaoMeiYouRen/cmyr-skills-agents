#!/usr/bin/env node

/**
 * sync-agents.mjs
 *
 * 将本仓库 agents/*.agent.md 增量同步到全局 agent 目录。
 * 只同步内容有差异或缺失的 agent 文件，不删除目标目录中已有的其他 agent。
 *
 * 用法：
 *   node scripts/sync-agents.mjs [--target <path>]... [--all-targets] [--agent <name>]... [--dry-run] [--force]
 *
 * 参数：
 *   --target <path>    手动指定全局 agent 目录，可重复；也支持逗号分隔
 *   --all-targets      同步到所有已存在的全局 agent 目录
 *   --agent <name>     只同步指定 agent，可重复；也支持逗号分隔
 *   --dry-run          仅预览将要同步的内容，不实际复制
 *   --force            忽略内容比较，强制覆盖所有 agent
 */

import { existsSync, cpSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import process from 'node:process'

const AGENT_FILE_SUFFIX = '.agent.md'

// ── 全局目录候选 ──────────────────────────────────────

export function getGlobalAgentDirs(home = homedir()) {
    return [
        { label: 'GitHub Copilot', path: join(home, '.copilot', 'agents') },
        { label: 'Claude Code', path: join(home, '.claude', 'agents') },
        { label: 'OpenCode', path: join(home, '.config', 'opencode', 'agents') },
    ]
}

export function discoverGlobalAgentDirs(home = homedir()) {
    return getGlobalAgentDirs(home).filter((item) => existsSync(item.path))
}

// ── 参数解析 ──────────────────────────────────────────

function splitList(value) {
    if (!value) {
        return []
    }
    return value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
}

function requireValue(args, index, flag) {
    const value = args[index]
    if (!value || value.startsWith('-')) {
        throw new Error(`${flag} 缺少参数值`)
    }
    return value
}

export function parseArgs(args) {
    const opts = { targets: [], allTargets: false, agents: [], dryRun: false, force: false, help: false }
    for (let i = 0; i < args.length; i++) {
        switch (args[i]) {
            case '--target':
            case '-t': {
                const values = splitList(requireValue(args, ++i, args[i - 1]))
                if (values.length === 0) {
                    throw new Error(`${args[i - 1]} 缺少参数值`)
                }
                opts.targets.push(...values)
                break
            }
            case '--all-targets':
                opts.allTargets = true
                break
            case '--agent':
            case '-a': {
                const values = splitList(requireValue(args, ++i, args[i - 1]))
                if (values.length === 0) {
                    throw new Error(`${args[i - 1]} 缺少参数值`)
                }
                opts.agents.push(...values)
                break
            }
            case '--dry-run':
            case '-n':
                opts.dryRun = true
                break
            case '--force':
            case '-f':
                opts.force = true
                break
            case '--help':
            case '-h':
                opts.help = true
                break
            default:
                throw new Error(`未知参数：${args[i]}`)
        }
    }
    return opts
}

function printHelp() {
    return `
sync-agents.mjs — 增量同步本仓库 agent 到全局 agent 目录

用法:
  node scripts/sync-agents.mjs [options]

选项:
  --target, -t <path>  手动指定目标目录，可重复或逗号分隔
  --all-targets        同步到所有已存在的全局 agent 目录
  --agent, -a <name>   只同步指定 agent，可重复或逗号分隔
  --dry-run, -n        预览模式，不实际复制文件
  --force, -f          强制覆盖，忽略内容比较
  --help, -h           显示帮助信息

注意:
  默认跳过 manifest.json deprecated.agents 中的已弃用 agent；显式 --agent 指定已弃用 agent 会报错。

全局目录候选:
  1. ~/.copilot/agents
  2. ~/.claude/agents
  3. ~/.config/opencode/agents
`.trim()
}

// ── 收集 agent 文件 ───────────────────────────────────

export function readDeprecatedAgents(manifestPath) {
    if (!manifestPath || !existsSync(manifestPath)) {
        return new Set()
    }
    try {
        const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
        const deprecated = manifest?.deprecated?.agents
        return new Set(Array.isArray(deprecated) ? deprecated : [])
    } catch {
        return new Set()
    }
}

export function collectSourceAgents(sourceDir, filter = [], { deprecated = [] } = {}) {
    if (!existsSync(sourceDir)) {
        throw new Error(`agents 目录不存在: ${sourceDir}`)
    }
    const deprecatedSet = deprecated instanceof Set ? deprecated : new Set(deprecated)
    const agents = readdirSync(sourceDir, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith(AGENT_FILE_SUFFIX))
        .map((entry) => ({
            name: entry.name.slice(0, -AGENT_FILE_SUFFIX.length),
            file: join(sourceDir, entry.name),
        }))
        .sort((a, b) => a.name.localeCompare(b.name))
    const byName = new Map(agents.map((agent) => [agent.name, agent]))

    if (filter.length === 0) {
        return agents.filter((agent) => !deprecatedSet.has(agent.name))
    }

    return filter.map((name) => {
        const agent = byName.get(name)
        if (!agent) {
            throw new Error(`agent 不存在: ${name}`)
        }
        if (deprecatedSet.has(name)) {
            throw new Error(`agent 已弃用，不能分发: ${name}（见 manifest.json deprecated.agents）`)
        }
        return agent
    })
}

// ── 文件比较与同步 ────────────────────────────────────

export function diffAgentFile(sourceFile, targetFile) {
    if (!existsSync(targetFile)) {
        return { status: 'missing' }
    }
    const same = readFileSync(sourceFile).equals(readFileSync(targetFile))
    return { status: same ? 'ok' : 'outdated' }
}

export function syncAgent(agent, targetDir, opts = {}) {
    const targetFile = join(targetDir, `${agent.name}${AGENT_FILE_SUFFIX}`)
    const diff = diffAgentFile(agent.file, targetFile)

    if (diff.status === 'ok' && !opts.force) {
        return { name: agent.name, status: 'skipped', reason: 'up-to-date' }
    }

    const reason = diff.status === 'missing' ? 'new-agent' : 'changed'
    if (opts.dryRun) {
        return { name: agent.name, status: 'would-sync', reason }
    }

    try {
        if (!existsSync(targetDir)) {
            throw new Error(`目标目录不存在: ${targetDir}`)
        }
        cpSync(agent.file, targetFile, { force: true })
        return { name: agent.name, status: 'synced', reason }
    } catch (error) {
        return { name: agent.name, status: 'error', reason: error.message }
    }
}

export function resolveTargets(opts, home = homedir()) {
    if (opts.targets.length > 0) {
        return opts.targets.map((targetPath) => ({ label: 'manual', path: targetPath }))
    }

    const discovered = discoverGlobalAgentDirs(home)
    if (discovered.length === 0) {
        return []
    }

    return opts.allTargets ? discovered : [discovered[0]]
}

export function runSyncAgents({
    args = process.argv.slice(2),
    sourceDir,
    home = homedir(),
    log = console.error,
    manifestPath,
    deprecatedAgents,
} = {}) {
    let opts
    try {
        opts = parseArgs(args)
    } catch (error) {
        log(`[sync-agents] ${error.message}`)
        return { exitCode: 2, results: [] }
    }
    if (opts.help) {
        log(printHelp())
        return { exitCode: 0, results: [] }
    }

    const scriptDir = dirname(fileURLToPath(import.meta.url))
    const projectRoot = resolve(scriptDir, '..')
    const resolvedSourceDir = sourceDir || join(projectRoot, 'agents')
    const resolvedManifestPath = manifestPath || join(dirname(resolvedSourceDir), 'manifest.json')

    if (!existsSync(resolvedSourceDir)) {
        log(`[sync-agents] Source directory not found: ${resolvedSourceDir}`)
        return { exitCode: 1, results: [] }
    }

    const targets = resolveTargets(opts, home)
    if (targets.length === 0) {
        log('[sync-agents] Could not auto-discover a global agents directory.')
        log('[sync-agents] Please specify one with --target <path>.')
        log('[sync-agents] Candidates checked: ~/.copilot/agents, ~/.claude/agents, ~/.config/opencode/agents')
        return { exitCode: 1, results: [] }
    }

    const missingTargets = targets.filter((target) => !existsSync(target.path))
    if (missingTargets.length > 0) {
        for (const target of missingTargets) {
            log(`[sync-agents] Target directory does not exist: ${target.path}`)
        }
        log('[sync-agents] Create it first or specify a different path with --target.')
        return { exitCode: 1, results: [] }
    }

    const deprecated = deprecatedAgents === undefined
        ? readDeprecatedAgents(resolvedManifestPath)
        : new Set(deprecatedAgents)

    let agents
    try {
        agents = collectSourceAgents(resolvedSourceDir, opts.agents, { deprecated })
    } catch (error) {
        log(`[sync-agents] ${error.message}`)
        return { exitCode: 1, results: [] }
    }

    log(`[sync-agents] Source: ${resolvedSourceDir}`)
    log(`[sync-agents] Targets: ${targets.map((target) => target.path).join(', ')}`)
    if (opts.dryRun) {
        log('[sync-agents] Mode: dry-run (preview only)')
    }
    if (opts.force) {
        log('[sync-agents] Mode: force (ignore content comparison)')
    }
    log('')

    const results = []
    let syncedCount = 0
    let skippedCount = 0
    let errorCount = 0

    for (const target of targets) {
        log(`[sync-agents] → ${target.path}`)
        for (const agent of agents) {
            const result = syncAgent(agent, target.path, opts)
            results.push({ target: target.path, ...result })

            switch (result.status) {
                case 'synced':
                    syncedCount++
                    log(`  ✓ ${agent.name} — ${result.reason}`)
                    break
                case 'would-sync':
                    syncedCount++
                    log(`  ○ ${agent.name} — would sync (${result.reason})`)
                    break
                case 'skipped':
                    skippedCount++
                    break
                case 'error':
                    errorCount++
                    log(`  ✗ ${agent.name} — ERROR: ${result.reason}`)
                    break
            }
        }
    }

    log(`\n[sync-agents] Done: ${syncedCount} synced/would-sync, ${skippedCount} skipped, ${errorCount} errors`)

    return { exitCode: errorCount > 0 ? 1 : 0, results }
}

function isExecutedDirectly(metaUrl) {
    if (!process.argv[1]) {
        return false
    }
    return resolve(process.argv[1]) === fileURLToPath(metaUrl)
}

if (isExecutedDirectly(import.meta.url)) {
    const { exitCode } = runSyncAgents()
    if (exitCode !== 0) {
        process.exitCode = exitCode
    }
}
