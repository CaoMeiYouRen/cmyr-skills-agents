#!/usr/bin/env node

/**
 * check-global-skills.mjs
 *
 * 检查全局技能目录中的 canonical 技能是否存在、是否与当前仓库一致。
 * 默认检查 security-guardian 与 ui-validator，默认扫描所有已存在的全局目录。
 *
 * 用法：
 *   node scripts/check-global-skills.mjs [--skill <name>]... [--target <path>]... [--install] [--json]
 *
 * 参数：
 *   --skill <name>   要检查的技能，可重复或逗号分隔；默认 security-guardian,ui-validator
 *   --target <path>  指定全局技能目录，可重复或逗号分隔；默认扫描全部候选
 *   --install        缺失或过期时从当前仓库安装/覆盖（需用户明确授权后执行）
 *   --json           以 JSON 输出结果
 */

import { existsSync, mkdirSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'

import {
    collectSourceSkills,
    diffSkillDirs,
    discoverGlobalDirs,
    getGlobalSkillDirs,
    syncSkill,
} from './sync-skills.mjs'

export const DEFAULT_SKILLS = ['security-guardian', 'ui-validator']

export function parseArgs(args) {
    const opts = { skills: [], targets: [], install: false, json: false }
    for (let i = 0; i < args.length; i++) {
        switch (args[i]) {
            case '--skill':
            case '-s':
                opts.skills.push(...splitList(args[++i]))
                break
            case '--target':
            case '-t':
                opts.targets.push(...splitList(args[++i]))
                break
            case '--install':
                opts.install = true
                break
            case '--json':
                opts.json = true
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
check-global-skills.mjs — 检查全局 canonical 技能

用法:
  node scripts/check-global-skills.mjs [options]

选项:
  --skill, -s <name>   要检查的技能，可重复或逗号分隔
  --target, -t <path>  指定全局技能目录，可重复或逗号分隔
  --install            缺失或过期时从当前仓库安装/覆盖（需用户明确授权）
  --json               以 JSON 输出结果
  --help, -h           显示帮助信息

默认技能:
  security-guardian,ui-validator

全局目录候选:
  1. ~/.copilot/skills
  2. ~/.claude/skills
  3. ~/.config/opencode/skills
`.trim())
}

export function checkGlobalSkills({
    sourceDir,
    home = homedir(),
    targets,
    skills = DEFAULT_SKILLS,
    install = false,
} = {}) {
    const resolvedSkills = skills.length > 0 ? skills : DEFAULT_SKILLS
    let sourceSkills
    try {
        sourceSkills = collectSourceSkills(sourceDir, resolvedSkills)
    } catch (error) {
        return {
            ok: false,
            reason: 'missing-source-skill',
            results: [],
            error: error.message,
            candidates: [],
        }
    }
    const resolvedTargets = targets && targets.length > 0
        ? targets.map((path) => ({ label: 'manual', path }))
        : discoverGlobalDirs(home)

    if (resolvedTargets.length === 0) {
        return {
            ok: false,
            reason: 'no-global-target',
            results: [],
            candidates: getGlobalSkillDirs(home).map((item) => item.path),
        }
    }

    const results = []
    for (const target of resolvedTargets) {
        const targetExists = existsSync(target.path)
        if (install && !targetExists) {
            mkdirSync(target.path, { recursive: true })
        }

        for (const skill of sourceSkills) {
            const skillTarget = join(target.path, skill.name)
            const diff = targetExists
                ? diffSkillDirs(skill.dir, skillTarget)
                : { status: 'missing-target', changedFiles: [] }

            let installed = false
            if (install && (diff.status !== 'ok')) {
                const syncResult = syncSkill(skill.name, skill.dir, target.path, { force: true, dryRun: false, clean: true })
                installed = syncResult.status === 'synced'
            }

            results.push({
                target: target.path,
                skill: skill.name,
                status: installed ? 'installed' : diff.status,
                changedFiles: diff.changedFiles,
            })
        }
    }

    const ok = results.every((item) => item.status === 'ok' || item.status === 'installed')
    return { ok, reason: ok ? 'ok' : 'drift', results }
}

function formatResult(result) {
    const lines = []
    for (const item of result.results) {
        const icon = item.status === 'ok' || item.status === 'installed' ? '✓' : '✗'
        lines.push(`${icon} ${item.skill} @ ${item.target} — ${item.status}`)
        for (const file of item.changedFiles) {
            lines.push(`    ${file.reason}: ${file.path}`)
        }
    }
    return lines.join('\n')
}

export function runCheck({ args = process.argv.slice(2), sourceDir, home = homedir(), log = console.log } = {}) {
    const opts = parseArgs(args)
    const scriptDir = dirname(fileURLToPath(import.meta.url))
    const projectRoot = resolve(scriptDir, '..')
    const resolvedSourceDir = sourceDir || join(projectRoot, 'skills')

    if (!existsSync(resolvedSourceDir)) {
        log(`[check-global-skills] Source directory not found: ${resolvedSourceDir}`)
        return { exitCode: 1, result: null }
    }

    const skills = opts.skills.length > 0 ? opts.skills : DEFAULT_SKILLS
    const result = checkGlobalSkills({
        sourceDir: resolvedSourceDir,
        home,
        targets: opts.targets,
        skills,
        install: opts.install,
    })

    if (opts.json) {
        log(JSON.stringify(result, null, 2))
    } else {
        log(formatResult(result))
        if (result.reason === 'missing-source-skill') {
            log(`\n${result.error}`)
        } else if (result.reason === 'no-global-target') {
            log('\n未找到全局技能目录。候选：')
            for (const candidate of result.candidates) {
                log(`  - ${candidate}`)
            }
            log('\n请先安装全局技能，例如：')
            log(`  node scripts/sync-skills.mjs --skill ${skills.join(',')} --target <全局目录>`)
        } else if (!result.ok) {
            log('\n存在缺失或漂移。授权后可执行：')
            log(`  node scripts/check-global-skills.mjs --skill ${skills.join(',')} --install`)
        }
    }

    return { exitCode: result.ok ? 0 : 1, result }
}

function isExecutedDirectly(metaUrl) {
    if (!process.argv[1]) {
        return false
    }
    return resolve(process.argv[1]) === fileURLToPath(metaUrl)
}

if (isExecutedDirectly(import.meta.url)) {
    const { exitCode } = runCheck()
    if (exitCode !== 0) process.exitCode = exitCode
}
