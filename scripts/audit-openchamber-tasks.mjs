#!/usr/bin/env node

/**
 * audit-openchamber-tasks.mjs — 只读盘点 OpenChamber scheduledTasks，映射 routine 家族与风险。
 *
 * 不修改 OpenChamber 配置或任何项目仓库；用于迁移前的盘点与 dry-run 预览。
 *
 * 用法：
 *   node scripts/audit-openchamber-tasks.mjs [--openchamber-dir <path>] [--project <name|path>]... [--json]
 */

import crypto from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

import { deriveTimeGate, detectHardcodedAbsolutePath, normalizeProjectPathForId } from './routines-lib.mjs'

const OPENCHAMBER_SCHEDULER_DEFAULTS = Object.freeze({
    globalConcurrency: 4,
    projectConcurrency: 2,
    jitterMaxMs: 2_000,
    maxRunMs: 30 * 60 * 1_000,
    wallClockCheckMs: 60_000,
    automaticRetry: 'daily/weekly/cron 不自动重试；仅 one-time 发送失败有退避重试',
})

function decodeProjectPathFromFile(filePath) {
    const stem = path.basename(filePath, '.json')
    if (!stem.startsWith('path_') || stem.startsWith('path_sha256_')) {
        return null
    }
    try {
        return Buffer.from(stem.slice('path_'.length), 'base64url').toString('utf8')
    } catch {
        return null
    }
}

export function classifyRoutineFamily(task) {
    const name = String(task?.name ?? '')
    const prompt = String(task?.execution?.prompt ?? '')
    if (/扫描巡检/.test(name) || /dependfix MCP|get_last_report|run_scan/.test(prompt)) {
        return 'daily-scan'
    }
    if (/审计|深审/.test(name)) {
        if (/月度|深审/.test(name)) {
            return 'monthly-audit'
        }
        if (/周/.test(name) || task?.schedule?.kind === 'weekly') {
            return 'weekly-audit'
        }
        return 'audit'
    }
    if (/待办推进|待办/.test(name)) {
        return 'daily-todo'
    }
    if (/CI|巡检|Issue\/PR|PR/.test(name)) {
        return 'daily-ci'
    }
    return 'unclassified'
}

export function extractTimeGate(prompt) {
    const match = /time-gate\.py["']?\s+(\d{2}:\d{2})/.exec(String(prompt ?? ''))
    return match ? match[1] : null
}

function scheduleSlotKey(schedule) {
    const timezone = schedule?.timezone ?? ''
    if (schedule?.kind === 'daily') {
        return `daily|${timezone}|${(schedule.times ?? []).join(',')}`
    }
    if (schedule?.kind === 'weekly') {
        return `weekly|${timezone}|${(schedule.weekdays ?? []).join(',')}|${(schedule.times ?? []).join(',')}`
    }
    if (schedule?.kind === 'cron') {
        const cron = String(schedule.cron ?? '').trim()
        const weekly = /^(\d{1,2}) (\d{1,2}) \* \* ([0-6])$/.exec(cron)
        if (weekly) {
            const time = `${String(weekly[2]).padStart(2, '0')}:${String(weekly[1]).padStart(2, '0')}`
            return `weekly|${timezone}|${weekly[3]}|${time}`
        }
        const monthly = /^(\d{1,2}) (\d{1,2}) (\d{1,2}) \* \*$/.exec(cron)
        if (monthly) {
            const time = `${String(monthly[2]).padStart(2, '0')}:${String(monthly[1]).padStart(2, '0')}`
            return `monthly|${timezone}|${monthly[3]}|${time}`
        }
        return `cron|${timezone}|${cron}`
    }
    if (schedule?.kind === 'once') {
        return `once|${timezone}|${schedule.date ?? ''} ${schedule.time ?? ''}`
    }
    return `unknown|${JSON.stringify(schedule ?? {})}`
}

function slotDisplayLabel(schedule) {
    if (schedule?.kind === 'daily') {
        return `daily ${(schedule.times ?? []).join(',')}`
    }
    if (schedule?.kind === 'weekly') {
        return `weekly [${(schedule.weekdays ?? []).join(',')}] ${(schedule.times ?? []).join(',')}`
    }
    if (schedule?.kind === 'cron') {
        return `cron ${String(schedule.cron ?? '').trim()}`
    }
    if (schedule?.kind === 'once') {
        return `once ${schedule.date ?? ''} ${schedule.time ?? ''}`
    }
    return 'unknown'
}

export function auditTasks(projects, { openchamberDir = path.join(homedir(), '.config', 'openchamber') } = {}) {
    const tasks = []
    for (const project of projects) {
        for (const task of project.tasks ?? []) {
            const prompt = String(task?.execution?.prompt ?? '')
            const expectedGate = deriveTimeGate(task?.schedule)
            const actualGate = extractTimeGate(prompt)
            let gateStatus = 'not-required'
            if (expectedGate && !actualGate) {
                gateStatus = 'missing'
            } else if (expectedGate && actualGate && actualGate !== expectedGate) {
                gateStatus = 'mismatch'
            } else if (expectedGate && actualGate && actualGate === expectedGate) {
                gateStatus = 'ok'
            } else if (!expectedGate && actualGate) {
                gateStatus = 'unverified'
            }
            tasks.push({
                project: project.project,
                projectPath: project.projectPath,
                taskId: task?.id ?? '',
                taskName: String(task?.name ?? ''),
                enabled: task?.enabled !== false,
                schedule: task?.schedule ?? null,
                scheduleLabel: slotDisplayLabel(task?.schedule),
                slotKey: scheduleSlotKey(task?.schedule),
                timezone: task?.schedule?.timezone ?? '',
                family: classifyRoutineFamily(task),
                expectedTimeGate: expectedGate,
                actualTimeGate: actualGate,
                gateStatus,
                promptChars: prompt.length,
                promptHash: crypto.createHash('sha256').update(prompt).digest('hex'),
                hasSessionListGuard: prompt.includes('session.list'),
                hardcodedPath: detectHardcodedAbsolutePath(prompt),
                execution: {
                    model: task?.execution?.providerID && task?.execution?.modelID
                        ? `${task.execution.providerID}/${task.execution.modelID}`
                        : null,
                    variant: task?.execution?.variant ?? null,
                    agent: task?.execution?.agent ?? null,
                    permissionAutoAccept: task?.execution?.permissionAutoAccept === true,
                },
                state: {
                    lastStatus: task?.state?.lastStatus ?? null,
                    lastRunAt: task?.state?.lastRunAt ?? null,
                    lastScheduledFor: task?.state?.lastScheduledFor ?? null,
                    lastDurationMs: task?.state?.lastDurationMs ?? null,
                    lastError: task?.state?.lastError ?? null,
                },
            })
        }
    }

    const familyCounts = {}
    for (const task of tasks) {
        familyCounts[task.family] = (familyCounts[task.family] ?? 0) + 1
    }

    const slotsMap = new Map()
    for (const task of tasks) {
        if (!task.enabled) {
            continue
        }
        const key = task.slotKey
        if (!slotsMap.has(key)) {
            slotsMap.set(key, {
                key,
                label: task.scheduleLabel,
                timezone: task.timezone,
                tasks: [],
            })
        }
        slotsMap.get(key).tasks.push({ project: task.project, taskName: task.taskName, taskId: task.taskId })
    }
    const slots = [...slotsMap.values()].map((slot) => {
        const byProject = new Map()
        for (const task of slot.tasks) {
            byProject.set(task.project, (byProject.get(task.project) ?? 0) + 1)
        }
        return {
            ...slot,
            count: slot.tasks.length,
            overGlobalConcurrency: slot.tasks.length > OPENCHAMBER_SCHEDULER_DEFAULTS.globalConcurrency,
            overProjectConcurrency: [...byProject.entries()].some(([, count]) => count > OPENCHAMBER_SCHEDULER_DEFAULTS.projectConcurrency),
        }
    }).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))

    const promptGroups = new Map()
    for (const task of tasks) {
        if (!promptGroups.has(task.promptHash)) {
            promptGroups.set(task.promptHash, [])
        }
        promptGroups.get(task.promptHash).push({ project: task.project, taskName: task.taskName })
    }
    const duplicatePrompts = [...promptGroups.values()].filter((group) => group.length > 1)

    const anomalies = []
    for (const task of tasks) {
        if (task.gateStatus === 'mismatch') {
            anomalies.push({
                code: 'time-gate-mismatch',
                severity: 'warning',
                project: task.project,
                taskName: task.taskName,
                message: `时间闸门 ${task.actualTimeGate} 与调度推导时刻 ${task.expectedTimeGate} 不一致`,
            })
        } else if (task.gateStatus === 'missing') {
            anomalies.push({
                code: 'time-gate-missing',
                severity: 'warning',
                project: task.project,
                taskName: task.taskName,
                message: `缺少时间闸门（调度期望 ${task.expectedTimeGate}）`,
            })
        }
        if (!task.hasSessionListGuard) {
            anomalies.push({
                code: 'occupancy-guard-missing',
                severity: 'warning',
                project: task.project,
                taskName: task.taskName,
                message: 'prompt 未检测到 session.list 占用检查',
            })
        }
        if (task.hardcodedPath) {
            anomalies.push({
                code: 'hardcoded-project-path',
                severity: 'info',
                project: task.project,
                taskName: task.taskName,
                message: `prompt 含本机绝对路径（${task.hardcodedPath}；迁移时由 {{projectPath}} 渲染）`,
            })
        }
        if (task.state.lastError || task.state.lastStatus === 'error') {
            anomalies.push({
                code: 'last-run-error',
                severity: 'warning',
                project: task.project,
                taskName: task.taskName,
                message: `最近运行异常：${task.state.lastError ?? task.state.lastStatus}`,
            })
        }
    }
    for (const slot of slots) {
        if (slot.overGlobalConcurrency) {
            anomalies.push({
                code: 'slot-over-global-concurrency',
                severity: 'warning',
                project: null,
                taskName: slot.label,
                message: `${slot.count} 个启用任务同槽触发，超过默认全局并发 ${OPENCHAMBER_SCHEDULER_DEFAULTS.globalConcurrency}（项目 ${OPENCHAMBER_SCHEDULER_DEFAULTS.projectConcurrency}）`,
            })
        }
    }
    for (const group of duplicatePrompts) {
        anomalies.push({
            code: 'duplicate-prompt',
            severity: 'warning',
            project: null,
            taskName: group.map((item) => `${item.project}/${item.taskName}`).join(', '),
            message: '多个任务的 prompt 完全重复',
        })
    }

    const summary = {
        projects: projects.length,
        tasks: tasks.length,
        enabledTasks: tasks.filter((task) => task.enabled).length,
        disabledTasks: tasks.filter((task) => !task.enabled).length,
        familyCounts,
        timeGateIssues: tasks.filter((task) => task.gateStatus === 'mismatch' || task.gateStatus === 'missing').length,
        slotConflicts: slots.filter((slot) => slot.count > 1).map((slot) => ({
            label: slot.label,
            timezone: slot.timezone,
            count: slot.count,
            overGlobalConcurrency: slot.overGlobalConcurrency,
        })),
        errorTasks: tasks.filter((task) => task.state.lastError || task.state.lastStatus === 'error').length,
        duplicatePrompts: duplicatePrompts.length,
        schedulerDefaults: OPENCHAMBER_SCHEDULER_DEFAULTS,
    }

    return {
        ok: true,
        openchamberDir: path.resolve(openchamberDir),
        summary,
        tasks,
        slots,
        anomalies,
    }
}

export function readOpenChamberTasksFromDisk({
    openchamberDir = path.join(homedir(), '.config', 'openchamber'),
    projectFilters = [],
} = {}) {
    const projectsDir = path.join(openchamberDir, 'projects')
    const projects = []
    const errors = []
    if (!existsSync(projectsDir)) {
        return { openchamberDir, projects, errors: [`projects 目录不存在：${projectsDir}`], directoryMissing: true }
    }
    const normalizedFilters = new Set(projectFilters.map((item) => normalizeProjectPathForId(path.resolve(item))))
    const entries = readdirSync(projectsDir).filter((name) => name.startsWith('path_') && name.endsWith('.json')).sort()
    for (const name of entries) {
        const filePath = path.join(projectsDir, name)
        const decodedPath = decodeProjectPathFromFile(filePath)
        const projectPath = decodedPath ?? null
        const projectName = projectPath ? path.basename(projectPath) : name.replace(/^path_|\.json$/g, '')
        if (normalizedFilters.size > 0) {
            const matches = (projectPath && normalizedFilters.has(normalizeProjectPathForId(projectPath)))
                || projectFilters.includes(projectName)
            if (!matches) {
                continue
            }
        }
        let data
        try {
            data = JSON.parse(readFileSync(filePath, 'utf8'))
        } catch (parseError) {
            errors.push(`${filePath}: 无法解析项目配置（${parseError.message}）`)
            continue
        }
        if (data && typeof data === 'object' && data.scheduledTasks !== undefined && !Array.isArray(data.scheduledTasks)) {
            errors.push(`${filePath}: scheduledTasks 不是数组`)
            continue
        }
        const tasks = Array.isArray(data?.scheduledTasks) ? data.scheduledTasks : []
        if (tasks.length === 0) {
            continue
        }
        projects.push({ project: projectName, projectPath, filePath, tasks })
    }
    return { openchamberDir, projects, errors }
}

function parseArgs(argv) {
    const options = {
        openchamberDir: process.env.OPENCHAMBER_DATA_DIR
            ? path.resolve(process.env.OPENCHAMBER_DATA_DIR)
            : path.join(homedir(), '.config', 'openchamber'),
        projects: [],
        json: false,
        help: false,
    }
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i]
        if (arg === '--openchamber-dir') {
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
        } else if (arg === '--project' || arg === '-p') {
            const value = argv[++i]
            if (!value || value.startsWith('-')) {
                throw new Error(`${arg} 缺少值`)
            }
            const projects = value.split(',').map((item) => item.trim()).filter(Boolean)
            if (projects.length === 0) {
                throw new Error(`${arg} 缺少值`)
            }
            options.projects.push(...projects)
        } else if (arg.startsWith('--project=')) {
            const projects = arg.slice('--project='.length).split(',').map((item) => item.trim()).filter(Boolean)
            if (projects.length === 0) {
                throw new Error('--project 缺少值')
            }
            options.projects.push(...projects)
        } else if (arg === '--json') {
            options.json = true
        } else if (arg === '--help' || arg === '-h') {
            options.help = true
        } else {
            throw new Error(`未知参数：${arg}`)
        }
    }
    return options
}

function printHelp() {
    return `
audit-openchamber-tasks.mjs — 只读盘点 OpenChamber scheduledTasks 并映射 routine 家族

用法:
  node scripts/audit-openchamber-tasks.mjs [options]

选项:
  --openchamber-dir <path>  OpenChamber 配置目录，默认 ~/.config/openchamber
  --project, -p <path|name> 只审计指定项目，可重复或逗号分隔
  --json                    输出 JSON
  --help, -h                显示帮助信息
`.trim()
}

function formatResult(result) {
    const lines = []
    lines.push(`OpenChamber scheduled tasks audit (${result.openchamberDir})`)
    lines.push(`项目 ${result.summary.projects} 个；任务 ${result.summary.tasks} 个（启用 ${result.summary.enabledTasks} / 禁用 ${result.summary.disabledTasks}）`)
    lines.push(`家族：${Object.entries(result.summary.familyCounts).map(([name, count]) => `${name}=${count}`).join(', ') || '无'}`)
    lines.push('同槽启用任务：')
    for (const slot of result.slots) {
        const flags = [
            slot.count > 1 ? `${slot.count} tasks` : '1 task',
            slot.overGlobalConcurrency ? '⚠>全局并发4' : '',
            slot.overProjectConcurrency ? '⚠>项目并发2' : '',
        ].filter(Boolean).join(' ')
        lines.push(`  - ${slot.label} (${slot.timezone || '未声明时区'}): ${flags} [${slot.tasks.map((task) => `${task.project}/${task.taskName}`).join('; ')}]`)
    }
    const issues = result.anomalies.filter((item) => item.severity === 'warning')
    const infos = result.anomalies.filter((item) => item.severity === 'info')
    if (issues.length > 0) {
        lines.push('告警：')
        for (const item of issues) {
            lines.push(`  - [${item.code}] ${item.project ? `${item.project}/` : ''}${item.taskName}: ${item.message}`)
        }
    }
    if (infos.length > 0) {
        lines.push(`提示：${infos.length} 条（如 hardcoded-project-path 等，详见 --json）`)
    }
    return lines.join('\n')
}

export function runCli({
    args = process.argv.slice(2),
    openchamberDir,
    log = console.log,
    errorLog = console.error,
} = {}) {
    let options
    try {
        options = parseArgs(args)
    } catch (parseError) {
        errorLog(`[audit-openchamber-tasks] ${parseError.message}`)
        return { exitCode: 2, result: null }
    }
    if (options.help) {
        log(printHelp())
        return { exitCode: 0, result: null }
    }
    const resolvedDir = openchamberDir ?? options.openchamberDir
    const disk = readOpenChamberTasksFromDisk({
        openchamberDir: resolvedDir,
        projectFilters: options.projects,
    })
    if (disk.directoryMissing) {
        errorLog(disk.errors.join('\n'))
        return { exitCode: 2, result: null }
    }
    const result = auditTasks(disk.projects, { openchamberDir: resolvedDir })
    result.errors = disk.errors
    result.ok = disk.errors.length === 0
    if (options.json) {
        log(JSON.stringify(result, null, 2))
    } else {
        log(formatResult(result))
        for (const item of disk.errors) {
            errorLog(`[audit-openchamber-tasks] ${item}`)
        }
    }
    return { exitCode: result.ok ? 0 : 1, result }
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
