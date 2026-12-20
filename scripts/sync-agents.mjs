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

import { existsSync, cpSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import process from 'node:process'

const AGENT_FILE_SUFFIX = '.agent.md'

// ── 全局目录候选 ──────────────────────────────────────

/**
 * 自动同步候选：OpenCode 全局目录优先，其次共享 hub（~/.copilot/agents）。
 * 不自动写入 ~/.claude/agents；需要时用 --target 显式指定。
 * 当 OpenCode 目录为指向共享 hub 的 junction/symlink 时，discover 按 realpath 去重。
 */
export function getGlobalAgentDirs(home = homedir()) {
    return [
        { label: 'OpenCode', path: join(home, '.config', 'opencode', 'agents') },
        { label: 'Shared hub', path: join(home, '.copilot', 'agents') },
    ]
}

export function discoverGlobalAgentDirs(home = homedir()) {
    const discovered = []
    const seen = new Set()
    for (const item of getGlobalAgentDirs(home)) {
        if (!existsSync(item.path)) {
            continue
        }
        let realPath
        try {
            realPath = realpathSync(item.path)
        } catch {
            realPath = resolve(item.path)
        }
        if (seen.has(realPath)) {
            continue
        }
        seen.add(realPath)
        discovered.push({ ...item, realPath })
    }
    return discovered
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
  agent id 以 frontmatter name 为准（缺省为文件名去 .md）；.agent.md 命名保留以兼容 Copilot/OpenCode。
  OpenChamber 配置编辑 API 按 <agentName>.md 查找，与 canonical .agent.md/frontmatter 显示名存在差异，编辑前需确认。

全局目录候选（按 realpath 去重）:
  1. OpenCode: ~/.config/opencode/agents（推荐链接到共享 hub）
  2. Shared hub: ~/.copilot/agents
  不自动写入 ~/.claude/agents；如需请显式 --target。
`.trim()
}

// ── frontmatter 与 agent id ───────────────────────────

export function parseAgentFrontmatter(content) {
    const normalized = String(content ?? '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
    const lines = normalized.split('\n')
    if (lines[0]?.trim() !== '---') {
        return { present: false, valid: true, data: {} }
    }
    const data = {}
    for (let i = 1; i < lines.length; i++) {
        const rawLine = lines[i]
        const line = rawLine.trim()
        if (line === '---' && !/^\s/.test(rawLine)) {
            return { present: true, valid: true, data }
        }
        if (!line || line.startsWith('#') || /^\s/.test(rawLine)) {
            continue
        }
        const match = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line)
        if (!match) {
            continue
        }
        const [, key, rawValue] = match
        data[key] = rawValue.trim().replace(/^(['"])(.*)\1$/, '$2')
    }
    return { present: true, valid: false, data }
}

/**
 * OpenCode v2.4.5 实测：agent id 取 frontmatter name；缺省为文件名去掉末尾 .md。
 * 例如 foo.agent.md 无 name 时 id 为 foo.agent。
 */
export function readAgentIdentity(filePath) {
    const parsed = parseAgentFrontmatter(readFileSync(filePath, 'utf8'))
    const frontmatterName = parsed.present && parsed.valid && typeof parsed.data.name === 'string'
        ? parsed.data.name.trim()
        : ''
    const id = frontmatterName || basename(filePath).replace(/\.md$/, '')
    return { id, frontmatterName: frontmatterName || null }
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
        .map((entry) => {
            const file = join(sourceDir, entry.name)
            const identity = readAgentIdentity(file)
            return {
                name: entry.name.slice(0, -AGENT_FILE_SUFFIX.length),
                agentId: identity.id,
                frontmatterName: identity.frontmatterName,
                file,
            }
        })
        .sort((a, b) => a.name.localeCompare(b.name))

    const idOwners = new Map()
    for (const agent of agents) {
        const owners = idOwners.get(agent.agentId) ?? []
        owners.push(agent.name)
        idOwners.set(agent.agentId, owners)
    }
    for (const [agentId, owners] of idOwners) {
        if (owners.length > 1) {
            throw new Error(`agent id 重复: ${agentId}（${owners.join(', ')}；OpenCode 以 frontmatter name 作为 agent id）`)
        }
    }

    const byName = new Map()
    const byId = new Map()
    for (const agent of agents) {
        byName.set(agent.name, agent)
        if (agent.agentId) {
            byId.set(agent.agentId, agent)
        }
    }

    if (filter.length === 0) {
        return agents.filter((agent) => !deprecatedSet.has(agent.name))
    }

    return filter.map((name) => {
        const agent = byName.get(name) ?? byId.get(name)
        if (!agent) {
            throw new Error(`agent 不存在: ${name}`)
        }
        if (deprecatedSet.has(name) || deprecatedSet.has(agent.name)) {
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

    const baseResult = { name: agent.name, agentId: agent.agentId }
    if (diff.status === 'ok' && !opts.force) {
        return { ...baseResult, status: 'skipped', reason: 'up-to-date' }
    }

    const reason = diff.status === 'missing' ? 'new-agent' : 'changed'
    if (opts.dryRun) {
        return { ...baseResult, status: 'would-sync', reason }
    }

    try {
        if (!existsSync(targetDir)) {
            throw new Error(`目标目录不存在: ${targetDir}`)
        }
        cpSync(agent.file, targetFile, { force: true })
        return { ...baseResult, status: 'synced', reason }
    } catch (error) {
        return { ...baseResult, status: 'error', reason: error.message }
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
        log('[sync-agents] 请先建立共享 hub 与 OpenCode 链接，或显式 --target <path>:')
        for (const candidate of getGlobalAgentDirs(home)) {
            log(`  - ${candidate.label}: ${candidate.path}`)
        }
        log('[sync-agents] 共享 hub: ~/.copilot/agents -> OpenCode ~/.config/opencode/agents（Windows junction / WSL symlink）')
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
    const nonDirectoryTargets = targets.filter((target) => {
        try {
            return !statSync(target.path).isDirectory()
        } catch {
            return true
        }
    })
    if (nonDirectoryTargets.length > 0) {
        for (const target of nonDirectoryTargets) {
            log(`[sync-agents] Target is not a directory: ${target.path}`)
        }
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
            const idText = agent.agentId && agent.agentId !== agent.name ? ` (id: ${agent.agentId})` : ''

            switch (result.status) {
                case 'synced':
                    syncedCount++
                    log(`  ✓ ${agent.name}${idText} — ${result.reason}`)
                    break
                case 'would-sync':
                    syncedCount++
                    log(`  ○ ${agent.name}${idText} — would sync (${result.reason})`)
                    break
                case 'skipped':
                    skippedCount++
                    break
                case 'error':
                    errorCount++
                    log(`  ✗ ${agent.name}${idText} — ERROR: ${result.reason}`)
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
