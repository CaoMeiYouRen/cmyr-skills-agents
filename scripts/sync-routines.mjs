#!/usr/bin/env node

/**
 * sync-routines.mjs — 将项目 `.ai/routines/*.md` 差异配置与共享模板合并渲染，
 * 并与 OpenChamber scheduledTasks 比较/同步。
 *
 * 默认严格只读（dry-run）；只有显式传入 `--apply` 才会通过 OpenChamber CLI 写入调度配置。
 *
 * 用法：
 *   node scripts/sync-routines.mjs --project <path> [--dry-run] [--json]
 *   node scripts/sync-routines.mjs --project <path> --apply [--openchamber-bin openchamber] [--port 8030]
 */

import { homedir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

import {
    buildSyncPlan,
    defaultRunCommand,
    executeSyncPlan,
    loadRoutineTemplates,
    parseOpenChamberScheduleListOutput,
} from './routines-lib.mjs'

function parseArgs(argv) {
    const options = {
        project: null,
        routines: [],
        configDir: null,
        templatesDir: null,
        openchamberDir: process.env.OPENCHAMBER_DATA_DIR
            ? path.resolve(process.env.OPENCHAMBER_DATA_DIR)
            : path.join(homedir(), '.config', 'openchamber'),
        apply: false,
        dryRun: false,
        json: false,
        showPrompts: false,
        fullDiff: false,
        openchamberBin: 'openchamber',
        port: null,
        help: false,
    }
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i]
        if (arg === '--project' || arg === '-p') {
            const value = argv[++i]
            if (!value || value.startsWith('-')) {
                throw new Error(`${arg} 缺少路径`)
            }
            options.project = value
        } else if (arg.startsWith('--project=')) {
            options.project = arg.slice('--project='.length)
            if (!options.project) {
                throw new Error('--project 缺少路径')
            }
        } else if (arg === '--routine' || arg === '-r') {
            const value = argv[++i]
            if (!value || value.startsWith('-')) {
                throw new Error(`${arg} 缺少值`)
            }
            options.routines.push(...value.split(',').map((item) => item.trim()).filter(Boolean))
        } else if (arg.startsWith('--routine=')) {
            const values = arg.slice('--routine='.length).split(',').map((item) => item.trim()).filter(Boolean)
            if (values.length === 0) {
                throw new Error('--routine 缺少值')
            }
            options.routines.push(...values)
        } else if (arg === '--config-dir') {
            const value = argv[++i]
            if (!value || value.startsWith('-')) {
                throw new Error('--config-dir 缺少路径')
            }
            options.configDir = value
        } else if (arg.startsWith('--config-dir=')) {
            options.configDir = arg.slice('--config-dir='.length)
            if (!options.configDir) {
                throw new Error('--config-dir 缺少路径')
            }
        } else if (arg === '--templates-dir') {
            const value = argv[++i]
            if (!value || value.startsWith('-')) {
                throw new Error('--templates-dir 缺少路径')
            }
            options.templatesDir = value
        } else if (arg.startsWith('--templates-dir=')) {
            options.templatesDir = arg.slice('--templates-dir='.length)
            if (!options.templatesDir) {
                throw new Error('--templates-dir 缺少路径')
            }
        } else if (arg === '--openchamber-dir') {
            const value = argv[++i]
            if (!value || value.startsWith('-')) {
                throw new Error('--openchamber-dir 缺少路径')
            }
            options.openchamberDir = value
        } else if (arg.startsWith('--openchamber-dir=')) {
            options.openchamberDir = arg.slice('--openchamber-dir='.length)
            if (!options.openchamberDir) {
                throw new Error('--openchamber-dir 缺少路径')
            }
        } else if (arg === '--apply') {
            options.apply = true
        } else if (arg === '--dry-run') {
            options.dryRun = true
        } else if (arg === '--json') {
            options.json = true
        } else if (arg === '--show-prompts') {
            options.showPrompts = true
        } else if (arg === '--full-diff') {
            options.fullDiff = true
        } else if (arg === '--openchamber-bin') {
            const value = argv[++i]
            if (!value || value.startsWith('-')) {
                throw new Error('--openchamber-bin 缺少值')
            }
            options.openchamberBin = value
        } else if (arg.startsWith('--openchamber-bin=')) {
            options.openchamberBin = arg.slice('--openchamber-bin='.length)
            if (!options.openchamberBin) {
                throw new Error('--openchamber-bin 缺少值')
            }
        } else if (arg === '--port') {
            const value = argv[++i]
            if (!value || !/^\d+$/.test(value)) {
                throw new Error('--port 必须是 1–65535 的整数')
            }
            const port = Number(value)
            if (port < 1 || port > 65535) {
                throw new Error('--port 必须是 1–65535 的整数')
            }
            options.port = port
        } else if (arg === '--help' || arg === '-h') {
            options.help = true
        } else {
            throw new Error(`未知参数：${arg}`)
        }
    }
    if (options.apply && options.dryRun) {
        throw new Error('--apply 与 --dry-run 不能同时使用')
    }
    return options
}

function printHelp() {
    return `
sync-routines.mjs — 渲染 routine 差异并生成/执行 OpenChamber 调度同步计划

用法:
  node scripts/sync-routines.mjs --project <path> [options]

选项:
  --project, -p <path>          项目根目录（读取 .ai/routines；用于解析 OpenChamber 项目配置）
  --routine, -r <name>          只处理指定 routine，可重复或逗号分隔
  --config-dir <path>           覆盖项目 routine 配置目录（默认 <project>/.ai/routines）
  --templates-dir <path>        共享模板目录，默认本仓库 routines/
  --openchamber-dir <path>      OpenChamber 配置目录，默认 ~/.config/openchamber
  --dry-run                     只读预览（默认）
  --apply                       通过 OpenChamber CLI 执行 create/update/enable/disable
  --json                        输出 JSON
  --show-prompts                预览时输出渲染后的 prompt
  --full-diff                   预览时输出完整 prompt diff（默认截断）
  --openchamber-bin <path>      OpenChamber CLI 路径，默认 openchamber
  --port <port>                 传给 OpenChamber CLI 的端口
  --help, -h                    显示帮助信息
`.trim()
}

function defaultTemplatesDir() {
    return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'routines')
}

function formatIssueLine(item) {
    const location = item.file ? ` ${item.file}` : ''
    const icon = item.severity === 'error' ? '✗' : '!'
    return `  ${icon} [${item.code}]${location}: ${item.message}`
}

function truncateText(text, maxLines) {
    const lines = String(text ?? '').split('\n')
    if (lines.length <= maxLines) {
        return lines.join('\n')
    }
    return `${lines.slice(0, maxLines).join('\n')}\n...（已截断，共 ${lines.length} 行；使用 --full-diff 或 --json 查看完整内容）`
}

function formatPlan(result, options) {
    const lines = []
    const mode = options.apply ? 'apply' : 'dry-run'
    lines.push(`Routine sync plan (${mode})`)
    lines.push(`project: ${result.projectDir}`)
    lines.push(`existing: ${result.existingFile}`)
    lines.push(`routines: ${result.routines?.length ?? 0}`)
    for (const item of result.errors ?? []) {
        lines.push(formatIssueLine(item))
    }
    for (const item of result.warnings ?? []) {
        lines.push(formatIssueLine(item))
    }
    for (const entry of result.plan ?? []) {
        const icon = entry.action === 'create' ? '+' : entry.action === 'update' ? '~' : '='
        lines.push(`${icon} ${entry.routine} [${entry.action}] task=${entry.taskName}${entry.existingId ? ` id=${entry.existingId}` : ''}${entry.changedFields?.length ? ` changed=${entry.changedFields.join(',')}` : ''}`)
        if (options.showPrompts && entry.desiredPrompt) {
            lines.push('  --- rendered prompt ---')
            lines.push(truncateText(entry.desiredPrompt, options.fullDiff ? Number.POSITIVE_INFINITY : 40).split('\n').map((line) => `  ${line}`).join('\n'))
        }
        if (entry.promptDiff) {
            lines.push('  --- prompt diff ---')
            lines.push(truncateText(entry.promptDiff, options.fullDiff ? Number.POSITIVE_INFINITY : 60).split('\n').map((line) => `  ${line}`).join('\n'))
        }
    }
    if (result.errors?.length > 0) {
        lines.push('\n存在校验/同步计划错误，未执行任何写入。')
    } else if (!options.apply) {
        lines.push('\n只读预览完成；确认后使用 --apply 同步到 OpenChamber scheduledTasks。')
    }
    return lines.join('\n')
}

export function runCli({
    args = process.argv.slice(2),
    templatesDir,
    openchamberDir,
    log = console.log,
    errorLog = console.error,
    runCommand,
} = {}) {
    let options
    try {
        options = parseArgs(args)
    } catch (parseError) {
        errorLog(`[sync-routines] ${parseError.message}`)
        return { exitCode: 2, result: null }
    }
    if (options.help) {
        log(printHelp())
        return { exitCode: 0, result: null }
    }
    if (!options.project) {
        errorLog('用法：node scripts/sync-routines.mjs --project <path> [--dry-run|--apply]')
        return { exitCode: 2, result: null }
    }

    const resolvedTemplatesDir = templatesDir ?? options.templatesDir ?? defaultTemplatesDir()
    const catalog = loadRoutineTemplates(resolvedTemplatesDir)
    if (!catalog.ok) {
        const result = {
            ok: false,
            errors: catalog.errors,
            warnings: catalog.warnings,
            routines: [],
            plan: [],
        }
        if (options.json) {
            log(JSON.stringify(result, null, 2))
        } else {
            log(catalog.errors.map(formatIssueLine).join('\n'))
        }
        return { exitCode: 1, result }
    }

    const runCommandImpl = runCommand ?? defaultRunCommand
    let liveTasks
    if (options.apply) {
        const listArgs = ['schedule', 'list', '--dir', options.project, '--json']
        if (options.port) {
            listArgs.push('--port', String(options.port))
        }
        try {
            const listOutput = runCommandImpl(options.openchamberBin, listArgs)
            liveTasks = parseOpenChamberScheduleListOutput(listOutput)
        } catch (listError) {
            const result = {
                ok: false,
                mode: 'apply',
                projectDir: path.resolve(options.project),
                configDir: path.resolve(options.configDir ?? path.join(options.project, '.ai', 'routines')),
                errors: [{
                    code: 'openchamber-list-failed',
                    severity: 'error',
                    file: '',
                    message: `无法通过 OpenChamber CLI 读取实时 scheduledTasks：${listError.message}`,
                }],
                warnings: catalog.warnings,
                routines: [],
                plan: [],
                executed: [],
                executionError: listError.message,
            }
            if (options.json) {
                log(JSON.stringify(result, null, 2))
            } else {
                log(formatIssueLine(result.errors[0]))
            }
            return { exitCode: 1, result }
        }
    }

    const plan = buildSyncPlan({
        projectDir: options.project,
        configDir: options.configDir,
        templates: catalog.templates,
        openchamberDir: openchamberDir ?? options.openchamberDir,
        routineNames: options.routines,
        port: options.port,
        existingTasks: liveTasks,
    })
    plan.warnings = [...catalog.warnings, ...(plan.warnings ?? [])]

    let execution = null
    if (plan.ok && options.apply) {
        execution = executeSyncPlan({
            plan: plan.plan,
            openchamberBin: options.openchamberBin,
            runCommand: runCommandImpl,
        })
    }
    const result = {
        ...plan,
        ok: plan.ok && (!execution || execution.ok),
        mode: options.apply ? 'apply' : 'dry-run',
        executed: execution?.executed ?? [],
        executionError: execution?.error ?? null,
    }

    if (options.json) {
        log(JSON.stringify(result, null, 2))
    } else {
        log(formatPlan(result, options))
        if (execution) {
            if (execution.executed.length > 0) {
                log('\n已执行命令：')
                for (const item of execution.executed) {
                    log(`  ${item.ok ? '✓' : '✗'} ${item.routine} ${item.action}`)
                }
            } else if (execution.ok) {
                log('\n无需同步（全部 noop）。')
            }
            if (!execution.ok) {
                log(`\n${execution.error}`)
            }
        }
    }

    const exitCode = result.ok ? 0 : 1
    return { exitCode, result }
}

function isExecutedDirectly(metaUrl) {
    if (!process.argv[1]) {
        return false
    }
    return path.resolve(process.argv[1]) === fileURLToPath(metaUrl)
}

if (isExecutedDirectly(import.meta.url)) {
    const { exitCode } = runCli()
    if (exitCode !== 0) {
        process.exitCode = exitCode
    }
}
