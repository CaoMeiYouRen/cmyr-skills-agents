import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import {
    buildPlanCommands,
    buildSyncPlan,
    executeSyncPlan,
    loadRoutineTemplates,
    resolveOpenChamberProjectConfig,
    validateProjectRoutines,
} from './routines-lib.mjs'
import { runCli } from './sync-routines.mjs'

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

function writeFile(root, relativePath, content) {
    const filePath = path.join(root, relativePath)
    mkdirSync(path.dirname(filePath), { recursive: true })
    writeFileSync(filePath, content)
}

function createFixture({ taskName = '午间 CI 巡检修复' } = {}) {
    const templatesDir = makeDir('sync-routines-templates-')
    writeFile(templatesDir, 'daily-ci.md', `---
name: daily-ci
description: 每日 CI
version: 1
---

# {{projectName}} daily-ci

项目：{{projectPath}} 分支：{{branch}} 时间闸门：{{timeGate}}

## 项目差异
{{projectDiff}}
`)
    const projectDir = makeDir('sync-routines-project-')
    const config = `---
routine: daily-ci
task-name: ${taskName}
schedule: daily 12:00
timezone: Asia/Shanghai
model: opencode-go/deepseek-v4.1-flash
variant: high
agent: Full Stack Master (全栈大师)
enabled: true
branch: master
---

- 只写项目差异。
`
    writeFile(projectDir, '.ai/routines/daily-ci.md', config)
    const openchamberDir = makeDir('sync-routines-openchamber-')
    const catalog = loadRoutineTemplates(templatesDir)
    const validation = validateProjectRoutines({ projectDir, templates: catalog.templates })
    return { templatesDir, projectDir, openchamberDir, catalog, routine: validation.routines[0] }
}

function writeOpenChamberTask(openchamberDir, projectDir, tasks) {
    const { filePath } = resolveOpenChamberProjectConfig(openchamberDir, projectDir)
    writeFile(path.dirname(filePath), path.basename(filePath), JSON.stringify({ version: 1, scheduledTasks: tasks }, null, 2))
    return filePath
}

function nonMutationRunner() {
    throw new Error('dry-run 不应调用命令执行器')
}

describe('buildSyncPlan', () => {
    it('无现成任务时生成 create 计划与 CLI 参数', () => {
        const { templatesDir, projectDir, openchamberDir, catalog } = createFixture()
        const plan = buildSyncPlan({
            projectDir,
            templatesDir,
            templates: catalog.templates,
            openchamberDir,
        })
        expect(plan.ok).toBe(true)
        expect(plan.plan).toHaveLength(1)
        expect(plan.plan[0].action).toBe('create')
        expect(plan.plan[0].commands).toHaveLength(1)
        const args = plan.plan[0].commands[0].args
        expect(args.slice(0, 3)).toEqual(['schedule', 'create', '--dir'])
        expect(args).toEqual(expect.arrayContaining(['--name', '午间 CI 巡检修复', '--model', 'opencode-go/deepseek-v4.1-flash', '--timezone', 'Asia/Shanghai', '--daily', '12:00', '--variant', 'high', '--agent', 'Full Stack Master (全栈大师)', '--json']))
    })

    it('现有任务完全一致时生成 noop 计划', () => {
        const { templatesDir, projectDir, openchamberDir, catalog, routine } = createFixture()
        writeOpenChamberTask(openchamberDir, projectDir, [{
            id: 'task-1',
            name: routine.taskName,
            enabled: true,
            schedule: routine.schedule,
            execution: {
                prompt: routine.prompt,
                providerID: 'opencode-go',
                modelID: 'deepseek-v4.1-flash',
                variant: 'high',
                agent: 'Full Stack Master (全栈大师)',
            },
            state: { lastStatus: 'idle' },
        }])
        const plan = buildSyncPlan({
            projectDir,
            templatesDir,
            templates: catalog.templates,
            openchamberDir,
        })
        expect(plan.ok).toBe(true)
        expect(plan.plan[0].action).toBe('noop')
        expect(plan.plan[0].commands).toEqual([])
    })

    it('现有任务差异时生成 update + enable/disable 命令与 prompt diff', () => {
        const { templatesDir, projectDir, openchamberDir, catalog, routine } = createFixture()
        writeOpenChamberTask(openchamberDir, projectDir, [{
            id: 'task-1',
            name: routine.taskName,
            enabled: false,
            schedule: routine.schedule,
            execution: {
                prompt: 'old prompt',
                providerID: 'opencode-go',
                modelID: 'deepseek-v4.1-flash',
                variant: 'high',
                agent: 'Full Stack Master (全栈大师)',
            },
            state: {},
        }])
        const plan = buildSyncPlan({
            projectDir,
            templatesDir,
            templates: catalog.templates,
            openchamberDir,
        })
        expect(plan.ok).toBe(true)
        expect(plan.plan[0].action).toBe('update')
        expect(plan.plan[0].changedFields).toEqual(expect.arrayContaining(['enabled', 'prompt']))
        expect(plan.plan[0].promptDiff).toContain('-old prompt')
        expect(plan.plan[0].promptDiff).toContain('+')
        expect(plan.plan[0].commands.map((item) => item.action)).toEqual(['update', 'enable'])
        expect(plan.plan[0].commands[0].args).toEqual(expect.arrayContaining(['schedule', 'update', '--task', 'task-1', '--json']))
    })

    it('拒绝重复现有任务名、loop 任务与未知 routine 过滤', () => {
        const { templatesDir, projectDir, openchamberDir, catalog, routine } = createFixture()
        writeOpenChamberTask(openchamberDir, projectDir, [
            { id: 'task-1', name: routine.taskName, enabled: true, schedule: routine.schedule, execution: { prompt: 'a' } },
            { id: 'task-2', name: routine.taskName, enabled: true, schedule: routine.schedule, execution: { prompt: 'b' } },
        ])
        const duplicate = buildSyncPlan({ projectDir, templatesDir, templates: catalog.templates, openchamberDir })
        expect(duplicate.ok).toBe(false)
        expect(duplicate.errors.map((item) => item.code)).toContain('duplicate-existing-task-name')

        writeOpenChamberTask(openchamberDir, projectDir, [
            { id: 'task-1', name: routine.taskName, enabled: true, loopFile: '/tmp/loop.md', schedule: routine.schedule, execution: { prompt: 'a' } },
        ])
        const loop = buildSyncPlan({ projectDir, templatesDir, templates: catalog.templates, openchamberDir })
        expect(loop.ok).toBe(false)
        expect(loop.errors.map((item) => item.code)).toContain('loop-task-managed-by-file')

        const unknownFilter = buildSyncPlan({
            projectDir,
            templatesDir,
            templates: catalog.templates,
            openchamberDir,
            routineNames: ['not-exists'],
        })
        expect(unknownFilter.ok).toBe(false)
        expect(unknownFilter.errors.map((item) => item.code)).toContain('routine-not-found')

        writeOpenChamberTask(openchamberDir, projectDir, [])
        const validFilter = buildSyncPlan({
            projectDir,
            templatesDir,
            templates: catalog.templates,
            openchamberDir,
            routineNames: ['daily-ci'],
        })
        expect(validFilter.ok).toBe(true)
        expect(validFilter.plan).toHaveLength(1)
    })

    it('enabled 单独变化时只生成 enable/disable 命令', () => {
        const { templatesDir, projectDir, openchamberDir, catalog, routine } = createFixture()
        writeOpenChamberTask(openchamberDir, projectDir, [{
            id: 'task-1',
            name: routine.taskName,
            enabled: false,
            schedule: routine.schedule,
            execution: {
                prompt: routine.prompt,
                providerID: 'opencode-go',
                modelID: 'deepseek-v4.1-flash',
                variant: 'high',
                agent: 'Full Stack Master (全栈大师)',
            },
            state: {},
        }])
        const plan = buildSyncPlan({ projectDir, templatesDir, templates: catalog.templates, openchamberDir })
        expect(plan.ok).toBe(true)
        expect(plan.plan[0].changedFields).toEqual(['enabled'])
        expect(plan.plan[0].commands.map((item) => item.action)).toEqual(['enable'])
    })

    it('生成 cron / once 调度 CLI 参数', () => {
        const base = {
            taskName: 'x',
            prompt: 'p',
            model: { raw: 'a/b' },
            timezone: 'Asia/Shanghai',
            enabled: true,
        }
        const cronArgs = buildPlanCommands({
            projectDir: '/tmp/project',
            routine: { ...base, schedule: { kind: 'cron', cron: '0 13 * * 5' } },
            action: 'create',
        })[0].args
        expect(cronArgs).toEqual(expect.arrayContaining(['--cron', '0 13 * * 5']))
        const onceArgs = buildPlanCommands({
            projectDir: '/tmp/project',
            routine: { ...base, schedule: { kind: 'once', date: '2026-12-31', time: '08:30' } },
            action: 'create',
        })[0].args
        expect(onceArgs).toEqual(expect.arrayContaining(['--once', '2026-12-31', '--time', '08:30']))
    })

    it('支持 configDir 覆盖与 --port 参数', () => {
        const { templatesDir, projectDir, openchamberDir, catalog } = createFixture()
        const configDir = makeDir('sync-routines-config-')
        writeFile(configDir, 'daily-ci.md', `---
routine: daily-ci
task-name: Port 任务
schedule: daily 12:00
model: opencode-go/deepseek-v4.1-flash
branch: master
---

- 外部预览配置。
`)
        const plan = buildSyncPlan({
            projectDir,
            configDir,
            templatesDir,
            templates: catalog.templates,
            openchamberDir,
            port: 8030,
        })
        expect(plan.ok).toBe(true)
        expect(plan.plan[0].taskName).toBe('Port 任务')
        expect(plan.plan[0].commands[0].args).toEqual(expect.arrayContaining(['--dir', projectDir, '--port', '8030']))
    })
})

describe('executeSyncPlan 与 sync-routines CLI', () => {
    it('默认 dry-run 不执行命令，JSON 输出计划', () => {
        const { templatesDir, projectDir, openchamberDir } = createFixture()
        const calls = []
        let output = ''
        const result = runCli({
            args: ['--project', projectDir, '--templates-dir', templatesDir, '--openchamber-dir', openchamberDir, '--json'],
            log: (message) => {
                output += message
            },
            errorLog: () => {},
            runCommand: (...args) => {
                calls.push(args)
                return ''
            },
        })
        expect(result.exitCode).toBe(0)
        expect(calls).toEqual([])
        const parsed = JSON.parse(output)
        expect(parsed.mode).toBe('dry-run')
        expect(parsed.ok).toBe(true)
        expect(parsed.plan[0].action).toBe('create')
        expect(parsed.executed).toEqual([])
    })

    it('--apply 先读取实时 schedule list，再通过注入的 runner 执行 update/enable', () => {
        const { templatesDir, projectDir, openchamberDir, routine } = createFixture()
        const existingTask = {
            id: 'task-1',
            name: routine.taskName,
            enabled: false,
            schedule: routine.schedule,
            execution: {
                prompt: 'old prompt',
                providerID: 'opencode-go',
                modelID: 'deepseek-v4.1-flash',
                variant: 'high',
                agent: 'Full Stack Master (全栈大师)',
            },
            state: {},
        }
        const calls = []
        const result = runCli({
            args: ['--project', projectDir, '--templates-dir', templatesDir, '--openchamber-dir', openchamberDir, '--apply', '--json'],
            log: () => {},
            errorLog: () => {},
            runCommand: (bin, args) => {
                calls.push([bin, ...args])
                if (args[1] === 'list') {
                    return JSON.stringify({ tasks: [existingTask] })
                }
                return '{}'
            },
        })
        expect(result.exitCode).toBe(0)
        expect(result.result.executed).toHaveLength(2)
        expect(result.result.existingSource).toBe('live-cli')
        expect(calls[0][0]).toBe('openchamber')
        expect(calls[0]).toEqual(expect.arrayContaining(['schedule', 'list', '--dir', projectDir, '--json']))
        expect(calls[1]).toEqual(expect.arrayContaining(['schedule', 'update', '--task', 'task-1']))
        expect(calls[2]).toEqual(expect.arrayContaining(['schedule', 'enable', '--task', 'task-1']))

        const callsAfterFailure = []
        const failingPlan = {
            ok: true,
            plan: [{
                routine: 'x',
                taskName: 'x',
                action: 'update',
                existingId: 'task-1',
                commands: [
                    { action: 'a', args: [] },
                    { action: 'b', args: [] },
                    { action: 'c', args: [] },
                ],
            }],
        }
        const failing = executeSyncPlan({
            plan: failingPlan.plan,
            runCommand: (_bin, args) => {
                callsAfterFailure.push(args)
                if (callsAfterFailure.length === 2) {
                    throw new Error('cli failed')
                }
                return '{}'
            },
        })
        expect(failing.ok).toBe(false)
        expect(failing.error).toContain('cli failed')
        expect(failing.error).toContain('--dry-run')
        expect(failing.executed).toHaveLength(2)
        expect(failing.executed[1].ok).toBe(false)
        expect(callsAfterFailure).toHaveLength(2)

        const cliFailureCalls = []
        const cliFailure = runCli({
            args: ['--project', projectDir, '--templates-dir', templatesDir, '--openchamber-dir', openchamberDir, '--apply', '--json'],
            log: () => {},
            errorLog: () => {},
            runCommand: (bin, args) => {
                cliFailureCalls.push(args)
                if (args[1] === 'list') {
                    return JSON.stringify({ tasks: [existingTask] })
                }
                throw new Error('apply failed')
            },
        })
        expect(cliFailure.exitCode).toBe(1)
        expect(cliFailure.result.ok).toBe(false)
        expect(cliFailureCalls.length).toBeGreaterThanOrEqual(2)
    })

    it('--apply 的实时 schedule list 失败/非法输出时 fail-closed，不执行写入命令', () => {
        const { templatesDir, projectDir, openchamberDir } = createFixture()
        const scenarios = [
            () => {
                throw new Error('list failed')
            },
            () => 'not-json',
            () => JSON.stringify({ tasks: null }),
        ]
        for (const response of scenarios) {
            const calls = []
            const result = runCli({
                args: ['--project', projectDir, '--templates-dir', templatesDir, '--openchamber-dir', openchamberDir, '--apply', '--json'],
                log: () => {},
                errorLog: () => {},
                runCommand: (bin, args) => {
                    calls.push(args)
                    if (args[1] === 'list') {
                        return response()
                    }
                    throw new Error(`unexpected write command: ${args.join(' ')}`)
                },
            })
            expect(result.exitCode).toBe(1)
            expect(result.result.ok).toBe(false)
            expect(result.result.errors[0].code).toBe('openchamber-list-failed')
            expect(calls).toHaveLength(1)
            expect(calls[0][1]).toBe('list')
        }
    })

    it('参数错误返回 2，计划错误返回 1，无需要更新时 noop 不执行命令', () => {
        const { templatesDir, projectDir, openchamberDir, routine } = createFixture()
        expect(runCli({
            args: ['--project', projectDir, '--apply', '--dry-run'],
            log: () => {},
            errorLog: () => {},
            runCommand: nonMutationRunner,
        }).exitCode).toBe(2)
        expect(runCli({
            args: [],
            log: () => {},
            errorLog: () => {},
            runCommand: nonMutationRunner,
        }).exitCode).toBe(2)
        for (const badArgs of [
            ['--project', projectDir, '--openchamber-dir='],
            ['--project', projectDir, '--config-dir='],
            ['--project=', '--templates-dir', templatesDir],
            ['--project', projectDir, '--port', '70000'],
        ]) {
            expect(runCli({
                args: badArgs,
                log: () => {},
                errorLog: () => {},
                runCommand: nonMutationRunner,
            }).exitCode).toBe(2)
        }

        const missingProject = runCli({
            args: ['--project', path.join(projectDir, 'missing'), '--templates-dir', templatesDir, '--openchamber-dir', openchamberDir],
            log: () => {},
            errorLog: () => {},
            runCommand: nonMutationRunner,
        })
        expect(missingProject.exitCode).toBe(1)

        writeOpenChamberTask(openchamberDir, projectDir, [{
            id: 'task-1',
            name: routine.taskName,
            enabled: true,
            schedule: routine.schedule,
            execution: {
                prompt: routine.prompt,
                providerID: 'opencode-go',
                modelID: 'deepseek-v4.1-flash',
                variant: 'high',
                agent: 'Full Stack Master (全栈大师)',
            },
            state: {},
        }])
        let output = ''
        const noop = runCli({
            args: ['--project', projectDir, '--templates-dir', templatesDir, '--openchamber-dir', openchamberDir, '--apply', '--json'],
            log: (message) => {
                output += message
            },
            errorLog: () => {},
            runCommand: (_bin, args) => {
                if (args[1] === 'list') {
                    return JSON.stringify({ tasks: [{
                        id: 'task-1',
                        name: routine.taskName,
                        enabled: true,
                        schedule: routine.schedule,
                        execution: {
                            prompt: routine.prompt,
                            providerID: 'opencode-go',
                            modelID: 'deepseek-v4.1-flash',
                            variant: 'high',
                            agent: 'Full Stack Master (全栈大师)',
                        },
                        state: {},
                    }] })
                }
                throw new Error(`unexpected command: ${args.join(' ')}`)
            },
        })
        expect(noop.exitCode).toBe(0)
        expect(JSON.parse(output).executed).toEqual([])
        expect(existsSync(path.join(projectDir, '.ai', 'routines', 'daily-ci.md'))).toBe(true)
    })
})
