import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import {
    auditTasks,
    classifyRoutineFamily,
    extractTimeGate,
    readOpenChamberTasksFromDisk,
    runCli,
} from './audit-openchamber-tasks.mjs'
import { createOpenChamberProjectId } from './routines-lib.mjs'

const createdDirs = []

afterEach(() => {
    while (createdDirs.length > 0) {
        rmSync(createdDirs.pop(), { recursive: true, force: true })
    }
})

function makeDir(prefix) {
    const dir = mkdtempSync(path.join(tmpdir(), prefix))
    createdDirs.push(dir)
    return dir
}

function writeJson(root, relativePath, value) {
    const filePath = path.join(root, relativePath)
    mkdirSync(path.dirname(filePath), { recursive: true })
    writeFileSync(filePath, JSON.stringify(value, null, 2))
}

function makeTask({ id, name, times = ['12:00'], gate, status = 'sent', lastError = null, prompt }) {
    return {
        id,
        name,
        enabled: true,
        schedule: { kind: 'daily', times, timezone: 'Asia/Shanghai' },
        execution: {
            prompt: prompt ?? `【时间闸门】\n${gate ? `python3 "$HOME/.config/openchamber/bin/time-gate.py" ${gate} --max-wait-min 180` : '无闸门'}\n调用 session.list 检查占用`,
            providerID: 'opencode-go',
            modelID: 'deepseek-v4.1-flash',
            variant: 'high',
            agent: 'Full Stack Master (全栈大师)',
        },
        state: { lastStatus: status, lastError },
    }
}

describe('family classification', () => {
    it('分类 daily-ci / daily-todo / daily-scan / weekly-audit / monthly-audit', () => {
        expect(classifyRoutineFamily({ name: '午间 CI 与 PR 巡检修复', execution: { prompt: 'gh run list' } })).toBe('daily-ci')
        expect(classifyRoutineFamily({ name: '傍晚待办推进', execution: { prompt: 'PDTFC+ todo.md' } })).toBe('daily-todo')
        expect(classifyRoutineFamily({ name: '午后 dependfix 扫描巡检修复', execution: { prompt: 'dependfix MCP' } })).toBe('daily-scan')
        expect(classifyRoutineFamily({ name: 'momei 周审计（安全 + UI）', schedule: { kind: 'cron' } })).toBe('weekly-audit')
        expect(classifyRoutineFamily({ name: 'momei 月度深审（安全 + UI）', schedule: { kind: 'cron' } })).toBe('monthly-audit')
        expect(classifyRoutineFamily({ name: 'caomei-ui 月度深度审计' })).toBe('monthly-audit')
    })

    it('提取时间闸门', () => {
        expect(extractTimeGate('python3 "/root/.config/openchamber/bin/time-gate.py" 12:00 --max-wait-min 180')).toBe('12:00')
        expect(extractTimeGate('没有时间闸门')).toBeNull()
    })
})

describe('auditTasks', () => {
    it('识别同槽并发、时间闸门缺失/不一致、最近运行异常与重复 prompt', () => {
        const duplicatePrompt = '相同 prompt session.list 12:00'
        const projects = [
            {
                project: 'p1',
                projectPath: '/projects/p1',
                tasks: [
                    makeTask({ id: '1', name: 'p1 CI', gate: '12:00', prompt: duplicatePrompt }),
                    makeTask({ id: '2', name: 'p1 周审计', times: ['13:00'], gate: null, prompt: '周审计 prompt session.list' }),
                ],
            },
            {
                project: 'p2',
                projectPath: '/projects/p2',
                tasks: [
                    makeTask({ id: '3', name: 'p2 CI', gate: '11:00', prompt: 'python3 "$HOME/.config/openchamber/bin/time-gate.py" 11:00 --max-wait-min 180 session.list' }),
                    makeTask({ id: '4', name: 'p2 月度深审', times: ['02:00'], gate: null, status: 'error', lastError: 'This operation was aborted' }),
                    makeTask({ id: '5', name: 'p2 扫描巡检修复', gate: '12:00', prompt: duplicatePrompt, lastError: 'aborted', status: 'error' }),
                ],
            },
        ]
        const result = auditTasks(projects)
        expect(result.summary.tasks).toBe(5)
        expect(result.summary.enabledTasks).toBe(5)
        expect(result.summary.familyCounts['daily-ci']).toBe(2)
        expect(result.summary.familyCounts['daily-scan']).toBe(1)
        expect(result.summary.timeGateIssues).toBe(5)
        expect(result.summary.errorTasks).toBe(2)
        expect(result.summary.duplicatePrompts).toBe(1)

        const twelve = result.slots.find((slot) => slot.label === 'daily 12:00')
        expect(twelve.count).toBe(3)
        expect(twelve.overGlobalConcurrency).toBe(false)
        expect(result.anomalies.map((item) => item.code)).toEqual(expect.arrayContaining([
            'time-gate-missing',
            'time-gate-mismatch',
            'last-run-error',
            'duplicate-prompt',
        ]))
    })

    it('同槽超过 OpenChamber 默认全局并发 4 或项目并发 2 时告警', () => {
        const projects = Array.from({ length: 5 }, (_, index) => ({
            project: `p${index}`,
            tasks: [makeTask({ id: String(index), name: `p${index} CI`, gate: '12:00', prompt: `p${index} session.list` })],
        }))
        const result = auditTasks(projects)
        expect(result.slots[0].count).toBe(5)
        expect(result.slots[0].overGlobalConcurrency).toBe(true)
        expect(result.anomalies.some((item) => item.code === 'slot-over-global-concurrency')).toBe(true)

        const perProject = auditTasks([{
            project: 'p1',
            tasks: [
                makeTask({ id: '1', name: 'p1 CI', gate: '12:00', prompt: 'a session.list' }),
                makeTask({ id: '2', name: 'p1 todo', gate: '12:00', prompt: 'b session.list' }),
                makeTask({ id: '3', name: 'p1 scan', gate: '12:00', prompt: 'c session.list' }),
            ],
        }])
        expect(perProject.slots[0].count).toBe(3)
        expect(perProject.slots[0].overProjectConcurrency).toBe(true)
    })
})

describe('readOpenChamberTasksFromDisk 与 CLI', () => {
    it('按 path_* 文件名读取项目 tasks，并支持项目过滤与 JSON 输出', () => {
        const openchamberDir = makeDir('audit-tasks-openchamber-')
        const projectPath = '/projects/demo'
        const projectId = createOpenChamberProjectId(projectPath)
        writeJson(openchamberDir, `projects/${projectId}.json`, {
            version: 1,
            scheduledTasks: [makeTask({ id: '1', name: 'demo CI', gate: '12:00', prompt: 'demo session.list' })],
        })
        const disk = readOpenChamberTasksFromDisk({ openchamberDir })
        expect(disk.errors).toEqual([])
        expect(disk.projects).toHaveLength(1)
        expect(disk.projects[0].project).toBe('demo')
        expect(disk.projects[0].projectPath).toBe(projectPath)

        let output = ''
        const cli = runCli({
            args: ['--openchamber-dir', openchamberDir, '--json'],
            log: (message) => {
                output += message
            },
            errorLog: () => {},
        })
        expect(cli.exitCode).toBe(0)
        expect(JSON.parse(output).summary.tasks).toBe(1)

        const filtered = readOpenChamberTasksFromDisk({ openchamberDir, projectFilters: ['demo'] })
        expect(filtered.projects).toHaveLength(1)
        const filteredOut = readOpenChamberTasksFromDisk({ openchamberDir, projectFilters: ['other'] })
        expect(filteredOut.projects).toEqual([])
        expect(runCli({
            args: ['--unknown'],
            log: () => {},
            errorLog: () => {},
        }).exitCode).toBe(2)
        expect(runCli({
            args: ['--openchamber-dir='],
            log: () => {},
            errorLog: () => {},
        }).exitCode).toBe(2)
        expect(runCli({
            args: ['--project='],
            log: () => {},
            errorLog: () => {},
        }).exitCode).toBe(2)
    })

    it('损坏的 path_*.json 进入 errors 并使 CLI 返回 1', () => {
        const openchamberDir = makeDir('audit-tasks-corrupt-')
        const projectId = createOpenChamberProjectId('/projects/demo')
        writeJson(openchamberDir, `projects/${projectId}.json`, {
            version: 1,
            scheduledTasks: [makeTask({ id: '1', name: 'demo CI', gate: '12:00', prompt: 'demo session.list' })],
        })
        const corruptId = createOpenChamberProjectId('/projects/broken')
        const corruptFile = path.join(openchamberDir, 'projects', `${corruptId}.json`)
        mkdirSync(path.dirname(corruptFile), { recursive: true })
        writeFileSync(corruptFile, '{not valid json')
        const disk = readOpenChamberTasksFromDisk({ openchamberDir })
        expect(disk.errors).toHaveLength(1)
        expect(disk.errors[0]).toContain('无法解析项目配置')

        let output = ''
        const cli = runCli({
            args: ['--openchamber-dir', openchamberDir, '--json'],
            log: (message) => {
                output += message
            },
            errorLog: () => {},
        })
        expect(cli.exitCode).toBe(1)
        const parsed = JSON.parse(output)
        expect(parsed.ok).toBe(false)
        expect(parsed.errors).toHaveLength(1)
        expect(parsed.summary.tasks).toBe(1)

        const filteredDisk = readOpenChamberTasksFromDisk({ openchamberDir, projectFilters: ['demo'] })
        expect(filteredDisk.errors).toEqual([])
        expect(filteredDisk.projects).toHaveLength(1)
    })

    it('全部项目配置损坏时 --json 仍输出 errors 并退出 1；projects 目录缺失才退出 2', () => {
        const openchamberDir = makeDir('audit-tasks-all-corrupt-')
        const corruptId = createOpenChamberProjectId('/projects/broken')
        const corruptFile = path.join(openchamberDir, 'projects', `${corruptId}.json`)
        mkdirSync(path.dirname(corruptFile), { recursive: true })
        writeFileSync(corruptFile, '{not valid json')
        let output = ''
        const cli = runCli({
            args: ['--openchamber-dir', openchamberDir, '--json'],
            log: (message) => {
                output += message
            },
            errorLog: () => {},
        })
        expect(cli.exitCode).toBe(1)
        const parsed = JSON.parse(output)
        expect(parsed.ok).toBe(false)
        expect(parsed.errors).toHaveLength(1)
        expect(parsed.summary.tasks).toBe(0)
    })

    it('projects 目录不存在时返回错误退出码 2', () => {
        const emptyDir = makeDir('audit-tasks-empty-')
        const cli = runCli({
            args: ['--openchamber-dir', emptyDir],
            log: () => {},
            errorLog: () => {},
        })
        expect(cli.exitCode).toBe(2)
    })
})
