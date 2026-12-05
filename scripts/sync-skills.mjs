#!/usr/bin/env node

/**
 * sync-skills.mjs
 *
 * 将本仓库 skills/ 目录下的技能增量同步到全局技能目录。
 * 只同步有更新（文件较新）或新增的技能，不删除目标目录中已有的其他文件。
 *
 * 用法：
 *   node scripts/sync-skills.mjs [--target <path>]... [--all-targets] [--skill <name>]... [--dry-run] [--force]
 *
 * 参数：
 *   --target <path>    手动指定全局技能目录，可重复；也支持逗号分隔
 *   --all-targets      同步到所有已存在的全局技能目录
 *   --skill <name>     只同步指定技能，可重复；也支持逗号分隔
 *   --dry-run          仅预览将要同步的内容，不实际复制
 *   --force            忽略时间比较，强制覆盖所有技能
 */

import { readdirSync, readFileSync, existsSync, mkdirSync, cpSync, rmSync } from 'node:fs'
import { resolve, relative, join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'

// ── 全局目录候选 ──────────────────────────────────────

export function getGlobalSkillDirs(home = homedir()) {
    return [
        { label: 'GitHub Copilot', path: join(home, '.copilot', 'skills') },
        { label: 'Claude Code', path: join(home, '.claude', 'skills') },
        { label: 'OpenCode', path: join(home, '.config', 'opencode', 'skills') },
    ]
}

export function discoverGlobalDirs(home = homedir()) {
    return getGlobalSkillDirs(home).filter((item) => existsSync(item.path))
}

// ── 参数解析 ──────────────────────────────────────────

export function parseArgs(args) {
    const opts = { targets: [], allTargets: false, skills: [], dryRun: false, force: false }
    for (let i = 0; i < args.length; i++) {
        switch (args[i]) {
            case '--target':
            case '-t':
                opts.targets.push(...splitList(args[++i]))
                break
            case '--all-targets':
                opts.allTargets = true
                break
            case '--skill':
            case '-s':
                opts.skills.push(...splitList(args[++i]))
                break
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
                printHelp()
                process.exit(0)
        }
    }
    return opts
}

function splitList(value) {
    if (!value) return []
    return value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
}

function printHelp() {
    console.log(`
sync-skills.mjs — 增量同步本仓库技能到全局技能目录

用法:
  node scripts/sync-skills.mjs [options]

选项:
  --target, -t <path>  手动指定目标目录，可重复或逗号分隔
  --all-targets        同步到所有已存在的全局技能目录
  --skill, -s <name>   只同步指定技能，可重复或逗号分隔
  --dry-run, -n        预览模式，不实际复制文件
  --force, -f          强制覆盖，忽略文件时间比较
  --help, -h           显示帮助信息

全局目录候选:
  1. ~/.copilot/skills
  2. ~/.claude/skills
  3. ~/.config/opencode/skills
`.trim())
}

// ── 被忽略的目录 ──────────────────────────────────────

const IGNORED_DIRS = new Set(['research-output'])

// ── 收集技能目录 ──────────────────────────────────────

export function collectSourceSkills(sourceDir, filter = []) {
    const entries = readdirSync(sourceDir, { withFileTypes: true })
    const skills = entries
        .filter((entry) => entry.isDirectory() && !IGNORED_DIRS.has(entry.name))
        .map((entry) => {
            const skillDir = join(sourceDir, entry.name)
            const skillMd = join(skillDir, 'SKILL.md')
            return {
                name: entry.name,
                dir: skillDir,
                hasSkillMd: existsSync(skillMd),
            }
        })
        .filter((skill) => skill.hasSkillMd)

    if (filter.length === 0) {
        return skills
    }

    const byName = new Map(skills.map((skill) => [skill.name, skill]))
    return filter.map((name) => {
        const skill = byName.get(name)
        if (!skill) {
            throw new Error(`技能不存在: ${name}`)
        }
        return skill
    })
}

// ── 文件比较 ──────────────────────────────────────────

export function listFiles(dir) {
    const files = []
    if (!existsSync(dir)) return files
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (IGNORED_DIRS.has(entry.name)) continue
        const fullPath = join(dir, entry.name)
        if (entry.isDirectory()) {
            files.push(...listFiles(fullPath))
        } else if (entry.isFile()) {
            files.push(fullPath)
        }
    }
    return files
}

export function diffSkillDirs(sourceDir, targetDir) {
    if (!existsSync(targetDir)) {
        return { status: 'missing', changedFiles: [] }
    }

    const sourceFiles = new Set(listFiles(sourceDir).map((file) => relative(sourceDir, file)))
    const targetFiles = new Set(listFiles(targetDir).map((file) => relative(targetDir, file)))
    const changedFiles = []

    for (const relPath of sourceFiles) {
        if (!targetFiles.has(relPath)) {
            changedFiles.push({ path: relPath, reason: 'missing-file' })
            continue
        }
        const sourceContent = readFileSync(join(sourceDir, relPath))
        const targetContent = readFileSync(join(targetDir, relPath))
        if (!sourceContent.equals(targetContent)) {
            changedFiles.push({ path: relPath, reason: 'content-mismatch' })
        }
    }

    for (const relPath of targetFiles) {
        if (!sourceFiles.has(relPath)) {
            changedFiles.push({ path: relPath, reason: 'extra-file' })
        }
    }

    return changedFiles.length > 0
        ? { status: 'outdated', changedFiles }
        : { status: 'ok', changedFiles: [] }
}

// ── 技能需要同步? ─────────────────────────────────────

export function needsSync(sourceDir, targetDir, force) {
    if (force) return { reason: 'forced' }

    if (!existsSync(targetDir)) {
        return { reason: 'new-skill' }
    }

    const diff = diffSkillDirs(sourceDir, targetDir)
    if (diff.status === 'outdated') {
        return { reason: 'changed', changedFiles: diff.changedFiles }
    }

    return null
}

// ── 清理目标中多余的技能文件 ──────────────────────────

export function cleanExtraFiles(sourceDir, targetDir) {
    const sourceFiles = new Set(listFiles(sourceDir).map((file) => relative(sourceDir, file)))
    const extraFiles = listFiles(targetDir)
        .map((file) => relative(targetDir, file))
        .filter((relPath) => !sourceFiles.has(relPath))

    for (const relPath of extraFiles) {
        rmSync(join(targetDir, relPath), { force: true })
    }

    return extraFiles
}

// ── 同步单个技能 ──────────────────────────────────────

export function syncSkill(skillName, sourceDir, targetDir, opts) {
    const result = needsSync(sourceDir, join(targetDir, skillName), opts.force)

    if (!result) {
        return { name: skillName, status: 'skipped', reason: 'up-to-date' }
    }

    if (opts.dryRun) {
        return {
            name: skillName,
            status: 'would-sync',
            reason: result.reason,
            changedFiles: result.changedFiles,
        }
    }

    try {
        const dest = join(targetDir, skillName)
        mkdirSync(dest, { recursive: true })
        cpSync(sourceDir, dest, { recursive: true, force: true })
        if (opts.clean) {
            cleanExtraFiles(sourceDir, dest)
        }
        return { name: skillName, status: 'synced', reason: result.reason }
    } catch (err) {
        return { name: skillName, status: 'error', reason: err.message }
    }
}

// ── 目标目录解析 ──────────────────────────────────────

export function resolveTargets(opts, home = homedir()) {
    if (opts.targets.length > 0) {
        return opts.targets.map((path) => ({ label: 'manual', path }))
    }

    const discovered = discoverGlobalDirs(home)
    if (discovered.length === 0) {
        return []
    }

    return opts.allTargets ? discovered : [discovered[0]]
}

// ── 入口 ──────────────────────────────────────────────

export function runSync({ args = process.argv.slice(2), sourceDir, home = homedir(), log = console.error } = {}) {
    const opts = parseArgs(args)

    const scriptDir = dirname(fileURLToPath(import.meta.url))
    const projectRoot = resolve(scriptDir, '..')
    const resolvedSourceDir = sourceDir || join(projectRoot, 'skills')

    if (!existsSync(resolvedSourceDir)) {
        log(`[sync-skills] Source directory not found: ${resolvedSourceDir}`)
        return { exitCode: 1, results: [] }
    }

    const targets = resolveTargets(opts, home)
    if (targets.length === 0) {
        log('[sync-skills] Could not auto-discover a global skills directory.')
        log('[sync-skills] Please specify one with --target <path>.')
        log('[sync-skills] Candidates checked: ~/.copilot/skills, ~/.claude/skills, ~/.config/opencode/skills')
        return { exitCode: 1, results: [] }
    }

    const missingTargets = targets.filter((target) => !existsSync(target.path))
    if (missingTargets.length > 0) {
        for (const target of missingTargets) {
            log(`[sync-skills] Target directory does not exist: ${target.path}`)
        }
        log('[sync-skills] Create it first or specify a different path with --target.')
        return { exitCode: 1, results: [] }
    }

    let skills
    try {
        skills = collectSourceSkills(resolvedSourceDir, opts.skills)
    } catch (error) {
        log(`[sync-skills] ${error.message}`)
        return { exitCode: 1, results: [] }
    }

    log(`[sync-skills] Source: ${resolvedSourceDir}`)
    log(`[sync-skills] Targets: ${targets.map((target) => target.path).join(', ')}`)
    if (opts.dryRun) log('[sync-skills] Mode: dry-run (preview only)')
    if (opts.force) log('[sync-skills] Mode: force (ignore timestamps)')
    log('')

    const results = []
    let syncedCount = 0
    let skippedCount = 0
    let errorCount = 0

    for (const target of targets) {
        log(`[sync-skills] → ${target.path}`)
        for (const skill of skills) {
            const result = syncSkill(skill.name, skill.dir, target.path, opts)
            results.push({ target: target.path, ...result })

            switch (result.status) {
                case 'synced':
                    syncedCount++
                    log(`  ✓ ${skill.name} — ${result.reason}`)
                    break
                case 'would-sync':
                    syncedCount++
                    log(`  ○ ${skill.name} — would sync (${result.reason})`)
                    if (result.changedFiles) {
                        for (const file of result.changedFiles) {
                            log(`      ${file.reason}: ${file.path}`)
                        }
                    }
                    break
                case 'skipped':
                    skippedCount++
                    break
                case 'error':
                    errorCount++
                    log(`  ✗ ${skill.name} — ERROR: ${result.reason}`)
                    break
            }
        }
    }

    log(`\n[sync-skills] Done: ${syncedCount} synced/would-sync, ${skippedCount} skipped, ${errorCount} errors`)

    return { exitCode: errorCount > 0 ? 1 : 0, results }
}

function isExecutedDirectly(metaUrl) {
    if (!process.argv[1]) {
        return false
    }
    return pathResolve(process.argv[1]) === fileURLToPath(metaUrl)
}

function pathResolve(value) {
    return resolve(value)
}

if (isExecutedDirectly(import.meta.url)) {
    const { exitCode } = runSync()
    if (exitCode !== 0) process.exitCode = exitCode
}
